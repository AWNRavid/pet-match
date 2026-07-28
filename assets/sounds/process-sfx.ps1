<#
.SYNOPSIS
  Memproses file audio mentah (dari AI generatif atau sumber lain) menjadi aset
  yang memenuhi ketentuan di README.md.

.DESCRIPTION
  Menangani semua ketentuan sekaligus: memotong senyap di awal, mono, fade-out
  anti-klik, batas durasi, dan normalisasi PUNCAK ke -3 dBFS.

  Normalisasi puncak dilakukan dua langkah (ukur lalu terapkan gain) karena
  filter `loudnorm` ffmpeg menargetkan loudness RATA-RATA (EBU R128), bukan
  puncak. Pada klip 0,25 detik loudnorm menghasilkan puncak sekitar -11 dB -
  jauh di bawah -3 dB yang diminta README. Ini terukur, bukan dugaan.

  Target internal adalah -3.5 dB karena encoding MP3 menaikkan puncak sedikit;
  hasil akhirnya mendarat di sekitar -3.4 dB.

.PARAMETER RawDir
  Folder berisi file mentah bernama <cue>-raw.<ext> (mis. match-raw.wav).

.PARAMETER OutDir
  Folder tujuan. Default: folder tempat script ini berada.

.EXAMPLE
  .\process-sfx.ps1 -RawDir "$env:TEMP\sfx-raw"

.NOTES
  Butuh ffmpeg dan ffprobe di PATH. Sudah diverifikasi dengan ffmpeg di
  C:\ffmpeg\bin pada mesin ini.
#>
param(
  [Parameter(Mandatory = $true)][string]$RawDir,
  [string]$OutDir = $PSScriptRoot
)

$ErrorActionPreference = 'Stop'

# Puncak yang dituju sebelum encoding. Sedikit di bawah -3 karena MP3 menaikkan
# puncak; hasil akhir mendarat di ~-3.4 dB.
$TARGET_PEAK_DB = -3.5

<#
  Spesifikasi per cue.

  Duration  = batas keras (-t). Diabaikan untuk IsLoop.
  FadeLen   = panjang fade-out; awal fade dihitung Duration - FadeLen. Tanpa ini
              potongan akan berbunyi klik. Diabaikan untuk IsLoop.
  Bitrate   = 32k cukup untuk efek pendek mono; jingle dan musik diberi lebih
  MaxKb     = batas ukuran saat verifikasi
  MaxDur    = batas durasi saat verifikasi
  IsLoop    = musik yang harus menyambung mulus. Melewati silenceremove, afade,
              dan truncate -- ketiganya merusak sambungan loop: silenceremove
              memotong awal, afade mem-fade ekor tepat di titik sambung, dan -t
              memotong di tengah gelombang.

  Batas dulu hardcoded (50 KB untuk semua, 1,5 s untuk win/lose berdasarkan NAMA,
  0,5 s untuk sisanya). Setiap file musik akan ditandai salah oleh aturan itu, jadi
  batasnya kini datang dari spec.
#>
$SPECS = @(
  @{ Cue = 'match';    Duration = 0.25; FadeLen = 0.03; Bitrate = '32k'; MaxKb = 50;  MaxDur = 0.5 }
  @{ Cue = 'cascade';  Duration = 0.22; FadeLen = 0.03; Bitrate = '32k'; MaxKb = 50;  MaxDur = 0.5 }
  @{ Cue = 'booster';  Duration = 0.40; FadeLen = 0.05; Bitrate = '32k'; MaxKb = 50;  MaxDur = 0.5 }
  @{ Cue = 'fall';     Duration = 0.15; FadeLen = 0.03; Bitrate = '32k'; MaxKb = 50;  MaxDur = 0.5 }
  @{ Cue = 'tap';      Duration = 0.12; FadeLen = 0.03; Bitrate = '32k'; MaxKb = 50;  MaxDur = 0.5 }
  # 0.48 supaya tetap di bawah batas 0,5 s README untuk efek (bukan jingle).
  @{ Cue = 'star';     Duration = 0.48; FadeLen = 0.06; Bitrate = '40k'; MaxKb = 50;  MaxDur = 0.5 }
  @{ Cue = 'win';      Duration = 1.25; FadeLen = 0.15; Bitrate = '48k'; MaxKb = 50;  MaxDur = 1.5 }
  @{ Cue = 'lose';     Duration = 1.00; FadeLen = 0.15; Bitrate = '48k'; MaxKb = 50;  MaxDur = 1.5 }

  # Musik: loop 25-31 detik. Tetap mono (README menyatakan mono cukup) dan 56k,
  # yang menjaga tiap file di bawah ~220 KB.
  @{ Cue = 'music-menu';       IsLoop = $true; Bitrate = '56k'; MaxKb = 300; MaxDur = 40 }
  @{ Cue = 'music-level-easy'; IsLoop = $true; Bitrate = '56k'; MaxKb = 300; MaxDur = 40 }
  @{ Cue = 'music-level-mid';  IsLoop = $true; Bitrate = '56k'; MaxKb = 300; MaxDur = 40 }
  @{ Cue = 'music-level-hard'; IsLoop = $true; Bitrate = '56k'; MaxKb = 300; MaxDur = 40 }
)

function Get-PeakDb([string]$Path) {
  # volumedetect melaporkan ke stderr, jadi stderr harus ditangkap.
  #
  # Sengaja TIDAK memakai `2>&1`: di Windows PowerShell 5.1 itu membungkus tiap
  # baris stderr sebuah native exe menjadi ErrorRecord, yang dengan
  # $ErrorActionPreference='Stop' menghentikan script pada baris informasi biasa
  # seperti "Guessed Channel Layout: mono". Redirect ke file menghindarinya
  # sepenuhnya.
  $errFile = Join-Path $env:TEMP "sfx-peak-$PID.txt"
  try {
    Start-Process -FilePath 'ffmpeg' -Wait -NoNewWindow `
      -ArgumentList @('-hide_banner', '-i', $Path, '-af', 'volumedetect', '-f', 'null', 'NUL') `
      -RedirectStandardError $errFile
    $output = Get-Content $errFile -Raw
    if ($output -match 'max_volume:\s*(-?[0-9.]+)\s*dB') { return [double]$Matches[1] }
    return $null
  } finally {
    Remove-Item $errFile -Force -ErrorAction SilentlyContinue
  }
}

<#
  Menjalankan ffmpeg tanpa stderr-nya diperlakukan sebagai error.

  ffmpeg menulis informasi rutin ke stderr. Memanggilnya langsung dengan
  $ErrorActionPreference='Stop' aktif membuat script berhenti pada pesan yang
  sama sekali bukan kegagalan. Start-Process memisahkan aliran itu, dan kode
  keluar tetap diperiksa oleh pemanggil.
#>
function Invoke-Ffmpeg([string[]]$Arguments) {
  $errFile = Join-Path $env:TEMP "sfx-ff-$PID.txt"
  try {
    $proc = Start-Process -FilePath 'ffmpeg' -Wait -NoNewWindow -PassThru `
      -ArgumentList $Arguments -RedirectStandardError $errFile
    if ($proc.ExitCode -ne 0) {
      $detail = (Get-Content $errFile -Raw) -split "`n" | Select-Object -Last 5
      throw "ffmpeg gagal (kode $($proc.ExitCode)):`n$($detail -join "`n")"
    }
  } finally {
    Remove-Item $errFile -Force -ErrorAction SilentlyContinue
  }
}

function Find-RawFile([string]$Cue) {
  foreach ($ext in @('wav', 'mp3', 'ogg', 'flac', 'm4a', 'aac')) {
    $candidate = Join-Path $RawDir "$Cue-raw.$ext"
    if (Test-Path $candidate) { return $candidate }
  }
  return $null
}

if (-not (Test-Path $RawDir)) { throw "Folder mentah tidak ada: $RawDir" }
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) { throw 'ffmpeg tidak ada di PATH' }

Write-Output "Sumber : $RawDir"
Write-Output "Tujuan : $OutDir"
Write-Output ''

$processed = @()
$skipped = @()

foreach ($spec in $SPECS) {
  $cue = $spec.Cue
  $raw = Find-RawFile $cue

  if (-not $raw) {
    # Bukan error: mengaktifkan sebagian cue itu sah, sisanya tetap senyap.
    $skipped += $cue
    continue
  }

  $stage1 = Join-Path $env:TEMP "sfx-stage1-$cue.wav"
  $final = Join-Path $OutDir "$cue.mp3"
  $isLoop = [bool]$spec.IsLoop

  # Langkah 1 - siapkan WAV mono. Belum di-encode supaya pengukuran puncak tidak
  # terpengaruh artefak MP3.
  if ($isLoop) {
    # Loop: HANYA konversi mono. Tanpa silenceremove (memotong awal sehingga loop
    # tidak lagi sepanjang jumlah bar), tanpa afade (mem-fade tepat di titik
    # sambung -- justru lubang yang mau dihindari), tanpa -t (memotong di tengah
    # gelombang). Sambungan harus sample-exact seperti yang disintesis.
    Invoke-Ffmpeg @('-y', '-loglevel', 'error', '-i', $raw,
      '-ac', '1', '-ar', '44100', $stage1)
  } else {
    $fadeStart = [math]::Round($spec.Duration - $spec.FadeLen, 3)
    $filter1 = "silenceremove=start_periods=1:start_threshold=-50dB," +
               "afade=t=out:st=$fadeStart" + ":d=$($spec.FadeLen)"
    Invoke-Ffmpeg @('-y', '-loglevel', 'error', '-i', $raw, '-af', $filter1,
      '-t', $spec.Duration, '-ac', '1', '-ar', '44100', $stage1)
  }

  # Langkah 2 - ukur puncak, hitung gain, encode.
  $peak = Get-PeakDb $stage1
  if ($null -eq $peak) { throw "Tidak bisa mengukur puncak untuk $cue" }
  $gain = [math]::Round($TARGET_PEAK_DB - $peak, 2)

  Invoke-Ffmpeg @('-y', '-loglevel', 'error', '-i', $stage1, '-af', "volume=${gain}dB",
    '-c:a', 'libmp3lame', '-b:a', $spec.Bitrate, $final)

  Remove-Item $stage1 -ErrorAction SilentlyContinue
  $processed += $cue
  $tag = if ($isLoop) { ' [loop]' } else { '' }
  Write-Output ("  {0,-17} gain {1,6} dB -> {2}{3}" -f $cue, $gain, (Split-Path $final -Leaf), $tag)
}

# cascade: dua jalur, tergantung dari mana file mentahnya datang.
#
# README meminta cascade "mirip match tapi sedikit lebih tinggi", dan hubungan itu
# harus tertanam di dalam FILE -- bukan diharapkan dari runtime. playSound() hanya
# menyetel volume dan tidak pernah mengubah pitch, jadi pitchForStep() di
# soundLogic.ts hanya memilih cue mana yang dimainkan.
#
# Jalur A (synth-sfx.py): cascade-raw.wav sudah disintesis dengan frekuensi lebih
#   tinggi lewat jalur kode yang sama seperti match, jadi sudah bersaudara. Sudah
#   diproses oleh loop di atas -- jangan digeser lagi, atau naik dua kali.
# Jalur B (AI generatif): tidak ada cascade-raw, jadi diturunkan dari match.mp3
#   lewat pitch shift. Faktor 1.18 (~3 semitone) sejalan dengan kenaikan 12% per
#   langkah di pitchForStep().
if ($processed -contains 'cascade') {
  Write-Output '  cascade   dipakai apa adanya (sudah disintesis pada nada lebih tinggi)'
} else {
  $matchPath = Join-Path $OutDir 'match.mp3'
  if (Test-Path $matchPath) {
    $cascadePath = Join-Path $OutDir 'cascade.mp3'
    Invoke-Ffmpeg @('-y', '-loglevel', 'error', '-i', $matchPath,
      '-af', 'asetrate=44100*1.18,aresample=44100',
      '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '32k', $cascadePath)
    $processed += 'cascade'
    $skipped = $skipped | Where-Object { $_ -ne 'cascade' }
    Write-Output '  cascade   diturunkan dari match.mp3 (pitch +18%)'
  } else {
    $skipped += 'cascade (butuh match.mp3)'
  }
}

Write-Output ''
Write-Output '=== Verifikasi ==='
$violations = @()

foreach ($file in Get-ChildItem (Join-Path $OutDir '*.mp3') | Sort-Object Name) {
  $kb = [math]::Round($file.Length / 1KB, 1)
  $dur = [double](& ffprobe -v error -show_entries format=duration -of csv=p=0 $file.FullName)
  $ch = & ffprobe -v error -select_streams a:0 -show_entries stream=channels -of csv=p=0 $file.FullName
  $peak = Get-PeakDb $file.FullName

  # Batas datang dari spec, bukan dari nama file. Versi lama memakai literal
  # (50 KB / 1,5 s untuk win|lose / 0,5 s sisanya), yang menandai setiap file musik
  # sebagai pelanggaran. Nilai cadangan di bawah dipakai untuk mp3 asing yang
  # kebetulan ada di folder ini.
  $spec = $SPECS | Where-Object { $_.Cue -eq $file.BaseName } | Select-Object -First 1
  $maxKb = if ($spec -and $spec.MaxKb) { $spec.MaxKb } else { 50 }
  $maxDur = if ($spec -and $spec.MaxDur) { $spec.MaxDur } else { 0.5 }

  $flags = @()
  if ($kb -gt $maxKb) { $flags += "UKURAN>${maxKb}KB" }
  if ([int]$ch -ne 1) { $flags += 'BUKAN-MONO' }
  if ($peak -gt -2.5) { $flags += 'PUNCAK-TERLALU-TINGGI' }
  if ($dur -gt $maxDur) { $flags += "DURASI>${maxDur}s" }
  if (-not $spec) { $flags += 'TIDAK-DIKENAL' }

  $status = if ($flags.Count -eq 0) { 'OK' } else { $flags -join ',' }
  if ($flags.Count -gt 0) { $violations += $file.Name }

  Write-Output ("  {0,-24} {1,7} KB  {2,6:N2}s  {3}ch  puncak {4,6:N1} dB  {5}" -f `
    $file.Name, $kb, $dur, $ch, $peak, $status)
}

Write-Output ''
if ($skipped.Count -gt 0) { Write-Output "Dilewati (tidak ada file mentah): $($skipped -join ', ')" }
if ($violations.Count -gt 0) {
  Write-Output "PERIKSA: $($violations -join ', ') - lihat tabel troubleshooting di PANDUAN-AI.md"
} elseif ($processed.Count -gt 0) {
  Write-Output "Semua $($processed.Count) file memenuhi ketentuan."
}

Write-Output ''
Write-Output 'Aset sudah aktif di kode (sounds.ts dan music.ts). Jalankan:'
Write-Output '  npx expo start --clear      # --clear penting saat aset berubah'
Write-Output ''
Write-Output 'Periksa dengan telinga - dua hal yang tidak bisa diukur otomatis:'
Write-Output '  1. lose.mp3 tidak boleh terdengar menghukum (aturan tegas di README).'
Write-Output '  2. Musik: dengarkan 2-3 putaran penuh, tidak boleh ada klik di sambungan.'

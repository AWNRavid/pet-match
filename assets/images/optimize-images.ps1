<#
.SYNOPSIS
  Mengecilkan gambar hewan ke ukuran yang benar-benar dipakai di layar.

.DESCRIPTION
  Gambar sumber berukuran 390x390 dan ~205 KB per file (total ~1,2 MB) - lebih
  besar dari SELURUH aset audio game ini (812 KB). Padahal ukuran render
  sebenarnya jauh lebih kecil: satu tile sekitar 43,5dp, jadi pada HP terpadat
  (density 4x / xxxhdpi) hanya butuh ~174 px.

  192x192 memberi sedikit kelebihan di atas kebutuhan itu, dan menurunkan tiap
  file ke ~66 KB. README utama menyebut "ukuran aplikasi penting untuk HP kelas
  bawah" - ini menghormatinya tanpa mengorbankan ketajaman.

  Sumber 390x390 dipindah ke source/ dan tetap di-commit, sehingga gambar bisa
  diproses ulang kalau nanti butuh resolusi lain. Folder itu tidak ikut ke APK.

.EXAMPLE
  .\optimize-images.ps1

.NOTES
  Butuh ffmpeg dan ffprobe di PATH. Mengikuti pola process-sfx.ps1 di
  assets/sounds/ termasuk verifikasi mandiri di akhir.
#>
param(
  [int]$Size = 192,
  [int]$MaxKb = 80
)

$ErrorActionPreference = 'Stop'

$here = $PSScriptRoot
$sourceDir = Join-Path $here 'source'

$PETS = @('cat', 'dog', 'rabbit', 'bird', 'turtle', 'hamster')

<#
  Menjalankan ffmpeg tanpa stderr diperlakukan sebagai error.

  ffmpeg menulis informasi rutin ke stderr. Memanggilnya langsung dengan
  $ErrorActionPreference='Stop' aktif membuat script berhenti pada pesan yang
  sama sekali bukan kegagalan. Pelajaran yang sama sudah dicatat di
  process-sfx.ps1.
#>
function Invoke-Ffmpeg([string[]]$Arguments) {
  $errFile = Join-Path $env:TEMP "img-ff-$PID.txt"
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

if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) { throw 'ffmpeg tidak ada di PATH' }

# Pindahkan sumber sekali saja. Kalau source/ sudah terisi, itu yang dipakai -
# menjalankan script dua kali tidak boleh mengecilkan gambar yang sudah kecil.
if (-not (Test-Path $sourceDir)) { New-Item -ItemType Directory -Force $sourceDir | Out-Null }

foreach ($pet in $PETS) {
  $name = "head-$pet-image.png"
  $bundled = Join-Path $here $name
  $source = Join-Path $sourceDir $name
  if ((Test-Path $bundled) -and -not (Test-Path $source)) {
    Move-Item $bundled $source
  }
}

Write-Output "Sumber : $sourceDir"
Write-Output "Tujuan : $here  (${Size}x${Size})"
Write-Output ''

$processed = @()
foreach ($pet in $PETS) {
  $name = "head-$pet-image.png"
  $source = Join-Path $sourceDir $name
  if (-not (Test-Path $source)) {
    Write-Output "  $pet : dilewati (tidak ada sumber)"
    continue
  }
  $out = Join-Path $here $name

  # Lanczos untuk penurunan skala: menjaga garis luar tetap tajam. Bilinear
  # bawaan membuat outline gelap gambar ini tampak berkabut.
  Invoke-Ffmpeg @('-y', '-loglevel', 'error', '-i', $source,
    '-vf', "scale=${Size}:${Size}:flags=lanczos",
    '-pix_fmt', 'rgba', $out)

  $processed += $pet
  $kb = [math]::Round((Get-Item $out).Length / 1KB, 1)
  Write-Output ("  {0,-8} -> {1,6} KB" -f $pet, $kb)
}

Write-Output ''
Write-Output '=== Verifikasi ==='
$violations = @()
$totalKb = 0

foreach ($pet in $PETS) {
  $out = Join-Path $here "head-$pet-image.png"
  if (-not (Test-Path $out)) { continue }

  $kb = [math]::Round((Get-Item $out).Length / 1KB, 1)
  $totalKb += $kb
  $dims = & ffprobe -v error -select_streams v:0 -show_entries stream=width,height,pix_fmt -of csv=p=0 $out
  $parts = $dims -split ','
  $w = [int]$parts[0]; $h = [int]$parts[1]; $fmt = $parts[2]

  $flags = @()
  if ($w -ne $Size -or $h -ne $Size) { $flags += "DIMENSI-${w}x${h}" }
  if ($kb -gt $MaxKb) { $flags += "UKURAN>${MaxKb}KB" }
  # Transparansi wajib: tile digambar di atas papan berpetak, jadi latar putih
  # akan tampak sebagai kotak.
  if ($fmt -notlike '*a*') { $flags += 'TANPA-ALPHA' }

  $status = if ($flags.Count -eq 0) { 'OK' } else { $flags -join ',' }
  if ($flags.Count -gt 0) { $violations += $pet }

  Write-Output ("  {0,-8} {1,4}x{2,-4} {3,-6} {4,6} KB  {5}" -f $pet, $w, $h, $fmt, $kb, $status)
}

Write-Output ''
Write-Output ("Total di-bundle: {0:N0} KB" -f $totalKb)
if ($violations.Count -gt 0) {
  Write-Output "PERIKSA: $($violations -join ', ')"
} elseif ($processed.Count -gt 0) {
  Write-Output "Semua $($processed.Count) gambar memenuhi ketentuan."
}

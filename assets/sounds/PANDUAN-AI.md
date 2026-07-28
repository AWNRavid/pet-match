# Membuat efek suara dengan AI generatif

Panduan untuk menghasilkan 8 file di folder ini menggunakan layanan text-to-audio,
lalu memprosesnya agar memenuhi ketentuan teknis di [README.md](README.md).

Perintah `ffmpeg` di bawah sudah diverifikasi terhadap ffmpeg yang terpasang di
mesin ini (`C:\ffmpeg\bin\ffmpeg`) — encoder `libmp3lame` dan filter `loudnorm`,
`silenceremove`, `afade` semuanya tersedia.

---

> **Alternatif tanpa akun:** [`synth-sfx.py`](synth-sfx.py) sudah menghasilkan
> kedelapan file lewat sintesis prosedural — tanpa layanan pihak ketiga, tanpa
> biaya, dan tanpa ambiguitas lisensi komersial. Panduan ini berguna kalau kamu
> ingin **mengganti sebagian** suara dengan tekstur yang lebih kaya, terutama
> `win` dan `star`.

## Hal yang perlu diketahui sebelum mulai

**AI generatif tidak selalu pilihan terbaik untuk suara sependek ini.** Enam dari
delapan cue di sini berdurasi 0,2–0,5 detik. Model text-to-audio dilatih untuk
suara kompleks (hujan, kerumunan, ledakan sinematik) dan cenderung menghasilkan:

- *noise floor* dan ekor reverb yang harus dipotong manual
- durasi jauh lebih panjang dari yang diminta
- hasil tidak deterministik — sulit membuat `match` dan `cascade` terdengar
  bersaudara, padahal README menuntut `cascade` = "mirip `match` tapi sedikit
  lebih tinggi"

Cue yang **paling diuntungkan** AI: `win.mp3` dan `star.mp3` (jingle, bisa lebih
panjang dan bertekstur). Cue yang paling sering mengecewakan: `tap.mp3` dan
`fall.mp3` — keduanya nyaris tidak punya isi selain transien.

Untuk `cascade.mp3`, cara paling andal adalah **menurunkan dari `match.mp3`**
lewat pitch shift, bukan generate terpisah. Perintahnya ada di Langkah 4.

### ⚠️ Lisensi komersial — periksa sebelum dipakai

Game ini akan dijual, jadi ini bukan formalitas:

| Layanan | Catatan lisensi |
|---|---|
| **ElevenLabs Sound Effects** | Penggunaan komersial umumnya butuh paket berbayar. Tier gratis biasanya **tidak** mengizinkan komersial. |
| **Stable Audio** | Ada tier yang mengizinkan komersial; model open-weight punya syarat berbeda dari layanan web-nya. |
| **Adobe Firefly / Audio** | Klaim aman-komersial, tapi ketersediaan fitur audio berubah-ubah. |
| **Meta AudioCraft / AudioGen** | Bobot model sering **non-komersial** (CC-BY-NC). Hati-hati. |

Selalu baca ToS yang berlaku **saat kamu generate** — ketentuan ini berubah. Kalau
ragu, aset CC0 dari [Kenney.nl](https://kenney.nl/assets?q=audio) tidak punya
ambiguitas sama sekali.

---

## Langkah 1 — Generate dengan prompt berikut

Prompt di bawah disusun dari kolom "Karakter yang cocok" di README, dengan
penekanan pada hal yang biasanya perlu ditekankan ke model: **durasi, tanpa
reverb, tanpa musik latar.**

Frasa `no reverb, no background noise, dry, isolated, single hit` layak
ditambahkan ke hampir semua prompt — itu yang paling menghemat kerja di Langkah 3.

### match.mp3
```
Short soft bubble pop sound effect, playful and cheerful, single hit,
0.25 seconds, dry, no reverb, no background noise, isolated, mono,
casual mobile puzzle game UI
```

### cascade.mp3
Jangan generate ini. **Turunkan dari `match.mp3`** — lihat Langkah 4.

### booster.mp3
```
Playful cartoon whoosh with soft sparkle burst, energetic but gentle,
child friendly, no harsh transient, 0.4 seconds, dry, no reverb,
isolated, casual mobile game power-up
```
Hindari kata "explosion" / "blast" — model akan memberi transien tajam yang
melanggar ketentuan "hindari suara mengagetkan" di README.

### fall.mp3
```
Very quiet soft rustle, light pattering of small objects settling,
extremely subtle, low volume, 0.3 seconds, dry, no reverb, isolated, mono
```
Cue ini bervolume 0.35 di [soundLogic.ts](../../src/audio/soundLogic.ts) — memang
dimaksudkan nyaris tidak terdengar. Kalau hasilnya menonjol, itu salah.

### win.mp3
```
Short cheerful victory jingle, bright marimba and xylophone, warm and
encouraging, children's game, 1.2 seconds, clean ending, no reverb tail,
no drums
```

### lose.mp3
```
Gentle encouraging descending chime, soft and warm, NOT sad, NOT a failure
buzzer, inviting another try, children's game, 1.0 seconds, no reverb,
no harsh tones
```
**Ini prompt paling penting untuk diperiksa dengan telinga.** README menegaskan
suara ini tidak boleh terdengar menghukum. Kalau hasilnya terasa seperti "kamu
gagal", buang dan generate ulang — jangan kompromi di sini.

### tap.mp3
```
Subtle soft UI click, muted wooden tick, very short, 0.12 seconds, dry,
no reverb, isolated, mobile app button
```

### star.mp3
```
Bright rewarding sparkle chime, magical shimmer, satisfying and celebratory,
ascending, children's game achievement, 0.6 seconds, clean tail, no reverb
```
README menyebut ini "momen hadiah utama" — layak paling banyak iterasi.

---

## Langkah 2 — Simpan hasil mentah

Buat folder kerja terpisah supaya file mentah tidak tercampur dengan aset final:

```powershell
mkdir "$env:TEMP\sfx-raw"
```

Simpan hasil download di sana dengan nama `match-raw.wav`, `booster-raw.wav`, dst.
Format mentah apa pun boleh (wav/mp3/ogg) — Langkah 3 akan mengonversinya.

---

## Langkah 3 — Proses dengan script (sudah teruji)

Jalankan satu perintah dari root project:

```powershell
.\assets\sounds\process-sfx.ps1 -RawDir "$env:TEMP\sfx-raw"
```

[`process-sfx.ps1`](process-sfx.ps1) menangani seluruh ketentuan README per cue:
memotong senyap di awal, mono, fade-out anti-klik, batas durasi, normalisasi
puncak, dan bitrate yang menjaga ukuran jauh di bawah 50 KB. Cue yang belum ada
file mentahnya dilewati tanpa error — mengaktifkan sebagian itu sah.

Script juga **memverifikasi hasilnya sendiri** dan menandai pelanggaran:

```
  match.mp3        1.3 KB   0.25s  1ch  puncak   -3.6 dB  OK
  cascade.mp3      1.2 KB   0.21s  1ch  puncak   -3.5 dB  OK
  win.mp3          7.7 KB   1.25s  1ch  puncak   -2.9 dB  OK
```

### Kenapa scriptnya dua langkah, bukan satu perintah ffmpeg

Ini penting kalau kamu ingin memproses manual: **`loudnorm` adalah filter yang
salah untuk kebutuhan ini.**

`loudnorm` menargetkan *loudness rata-rata* (EBU R128), sementara README meminta
normalisasi ke −3 dBFS yang berarti *puncak*. Parameter `TP` di loudnorm hanya
batas atas, bukan target. Diukur pada mesin ini dengan klip uji 0,25 detik:

| Cara | Puncak hasil |
|---|---|
| `loudnorm=I=-16:TP=-3` | **−11,5 dB** ❌ jauh terlalu pelan |
| Ukur puncak → terapkan gain | **−3,4 dB** ✅ |

Untuk klip sependek ini, loudness rata-rata dan puncak sangat berbeda, jadi
loudnorm meleset jauh. Karena itu script mengukur puncak dengan `volumedetect`
lebih dulu, menghitung gain yang tepat, lalu menerapkannya.

Targetnya −3,5 dB, bukan −3,0, karena encoding MP3 menaikkan puncak sedikit;
hasil akhirnya mendarat tepat di sekitar −3 dB.

### Kalau tetap ingin manual

```powershell
# Langkah A - potong, mono, fade (belum di-encode)
ffmpeg -y -i "$env:TEMP\sfx-raw\match-raw.wav" `
  -af "silenceremove=start_periods=1:start_threshold=-50dB,afade=t=out:st=0.22:d=0.03" `
  -t 0.25 -ac 1 -ar 44100 stage1.wav

# Langkah B - ukur puncaknya
ffmpeg -hide_banner -i stage1.wav -af volumedetect -f null NUL

# Langkah C - hitung gain = -3.5 - (puncak terukur), lalu terapkan.
# Contoh: puncak -18.1 dB  =>  gain 15.1 dB
ffmpeg -y -i stage1.wav -af "volume=15.1dB" -c:a libmp3lame -b:a 32k `
  "assets\sounds\match.mp3"
```

Durasi per cue (`-t`) dan awal fade (`st` ≈ `-t` minus durasi fade) ada di tabel
`$SPECS` dalam script.

---

## Langkah 4 — cascade.mp3 dibuat otomatis

Tidak perlu tindakan: script menurunkannya dari `match.mp3` lewat pitch shift
+18% (~3 semitone), yang sekaligus memendekkan clip — persis yang diinginkan
untuk reaksi berantai.

Faktor 1.18 dipilih agar sejalan dengan
[`pitchForStep`](../../src/audio/soundLogic.ts) yang menaikkan 12% per langkah
cascade. Ubah angkanya di script kalau ingin kontras lebih terasa.

---

## Langkah 5 — Periksa dengan telinga

Script sudah memverifikasi angkanya. Yang tidak bisa diperiksa otomatis:

**Checklist akhir:**

- [ ] Tidak ada klik di awal/akhir (dengarkan berulang, 5–6 kali)
- [ ] **`lose.mp3` tidak terdengar menghukum** — ini yang paling mudah salah.
      Perdengarkan ke orang lain tanpa memberi konteks; kalau reaksinya "kok
      sedih", ganti.
- [ ] `fall.mp3` nyaris tidak terdengar saat dimainkan bersama `match` (memang
      dimaksudkan begitu — volumenya 0.35 di kode)
- [ ] `cascade` terdengar bersaudara dengan `match`, bukan suara asing
- [ ] `star.mp3` terasa memuaskan — README menyebutnya "momen hadiah utama"
- [ ] Diuji **volume penuh di HP**, bukan headphone (README: speaker HP kelas
      bawah mendistorsi bass jauh lebih cepat)
- [ ] Mainkan satu level penuh: cascade panjang tidak boleh terdengar seperti
      derau. Kalau iya, naikkan `MIN_REPEAT_MS` di
      [soundLogic.ts](../../src/audio/soundLogic.ts).

---

## Langkah 6 — Aktifkan di kode

File `.mp3` saja tidak membuat suara berbunyi. Buka
[src/audio/sounds.ts](../../src/audio/sounds.ts), cari `loadAsset`, lalu hapus
`//` pada baris yang file-nya sudah ada:

```ts
function loadAsset(key: SoundKey): number | null {
  try {
    switch (key) {
      case 'match': return require('../../assets/sounds/match.mp3');
      case 'cascade': return require('../../assets/sounds/cascade.mp3');
      // ...dan seterusnya
```

Hapus juga baris `void key;` di atas `switch` — itu hanya ada supaya TypeScript
tidak mengeluh saat semua case masih dikomentari.

Metro me-resolve `require()` saat build, jadi path harus harfiah dan tidak bisa
dibuat otomatis. Boleh mengaktifkan sebagian saja — cue yang masih dikomentari
tetap senyap tanpa error.

Setelah itu jalankan ulang:

```powershell
npx expo start --clear
```

`--clear` penting: Metro men-cache daftar aset, jadi file baru kadang tidak
terdeteksi tanpa itu.

---

## Kalau hasil AI kurang memuaskan

Berdasarkan karakter tiap cue, ini yang biasanya terjadi dan solusinya:

| Masalah | Sebab & solusi |
|---|---|
| Suara terasa "terlambat" | Ada senyap di awal. Script sudah memotongnya; kalau masih terasa, naikkan `start_threshold` dari `-50dB` ke `-40dB` di script. |
| Ada klik di ujung | `-t` memotong gelombang di tengah siklus. Naikkan `FadeLen` cue itu di tabel `$SPECS`. |
| Terlalu bergema | Model mengabaikan "no reverb". Pendekkan `Duration` di `$SPECS`, atau sisipkan `,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse` ke `$filter1` untuk memangkas ekornya. |
| `match` dan `cascade` tidak nyambung | Jangan generate `cascade` terpisah — biarkan script menurunkannya. |
| `lose` terdengar menghukum | Ganti prompt: hindari "fail", "wrong", "error", "buzzer", "sad". Pakai "gentle", "encouraging", "inviting another try". |
| Ukuran > 50 KB | Turunkan `Bitrate` cue itu di `$SPECS` ke `'24k'`. |
| Terdistorsi di HP | Turunkan `$TARGET_PEAK_DB` ke `-5` atau `-6`. Volume relatif tetap terjaga karena semua cue dinormalisasi ke target yang sama. |
| Script berhenti dengan `NativeCommandError` | Terjadi kalau kamu memodifikasi script dan memanggil `ffmpeg` langsung dengan `2>&1`. PowerShell 5.1 memperlakukan stderr native exe sebagai error. Pakai helper `Invoke-Ffmpeg` yang sudah ada. |

Ingat: volume relatif antar-cue **sudah diatur di kode**
([VOLUMES](../../src/audio/soundLogic.ts)), jadi jangan mencoba menyeimbangkannya
saat mastering. Normalisasi semua ke target yang sama dan biarkan kode yang
mengatur proporsinya.

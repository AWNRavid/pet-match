# Menyiapkan build Android di komputer ini

Panduan khusus untuk mesin ini, disusun dari hasil pemeriksaan sistem — bukan
langkah generik. Tujuan akhirnya: `npx expo run:android` berhasil memasang
aplikasi ke HP Android fisik, sehingga pembelian RevenueCat bisa dites.

## Kondisi awal yang terdeteksi

| Komponen | Status |
|---|---|
| Android SDK | ❌ **Belum ada.** `ANDROID_HOME` menunjuk ke `C:\Users\AWN\AppData\Local\Android\Sdk` yang tidak ada |
| Android Studio | ❌ Belum terpasang (`JAVA_HOME` mesin masih menunjuk ke `...\Android Studio\jbr` — sisa instalasi lama) |
| JDK 17 | ✅ **Sudah ada** di `C:\Program Files\Microsoft\jdk-17.0.11.9-hotspot` |
| Java 8 | ⚠️ Ada di PATH, terlalu tua untuk RN 0.86 — akan tertimpa oleh JDK Android Studio |
| Folder `android/` | ⚠️ **Basi.** Dibuat 22 Juli, sedangkan `react-native-purchases` dipasang 27 Juli. Tidak mengandung modul native RevenueCat |
| Disk bebas | ✅ 58 GB (cukup; butuh ~10 GB) |

## Langkah 1 — Pasang Android Studio

Unduh dari <https://developer.android.com/studio> (installer `.exe`, ±1,1 GB).

Saat installer jalan, pastikan **Android SDK** dan **Android SDK Platform** ikut
tercentang (bawaannya sudah begitu). Emulator tidak wajib — kita pakai HP fisik.

Setelah selesai, buka Android Studio sekali sampai layar sambutan muncul. Wizard
pertama itulah yang benar-benar mengunduh SDK-nya (±3–5 GB). Biarkan sampai
tuntas.

## Langkah 2 — Pasang SDK Platform 36

Project ini menargetkan `compileSdkVersion 36` (lihat `app.json`), jadi platform
itu harus ada.

Di Android Studio: **More Actions → SDK Manager** (atau Settings → Languages &
Frameworks → Android SDK). Di tab **SDK Platforms**, centang:

- **Android API 36**

Lalu di tab **SDK Tools**, pastikan tercentang:

- **Android SDK Build-Tools**
- **Android SDK Platform-Tools** ← ini yang berisi `adb`
- **Android SDK Command-line Tools**

Klik Apply dan tunggu unduhannya.

## Langkah 3 — Perbaiki ANDROID_HOME

`ANDROID_HOME` saat ini menunjuk ke folder yang tidak ada. Android Studio
biasanya memasang SDK ke path yang sama (`C:\Users\AWN\AppData\Local\Android\Sdk`),
jadi variabel lama itu bisa jadi langsung benar setelah Langkah 1–2.

Verifikasi di **PowerShell yang baru dibuka** (penting: terminal lama tidak
melihat perubahan environment):

```powershell
Test-Path "$env:ANDROID_HOME\platform-tools\adb.exe"
```

- `True` → sudah benar, lanjut ke Langkah 4.
- `False` → cari lokasi sebenarnya di SDK Manager (tertulis di kolom *Android SDK
  Location* paling atas), lalu set ulang:

```powershell
[Environment]::SetEnvironmentVariable('ANDROID_HOME','<path dari SDK Manager>','User')
```

Tutup dan buka lagi terminal setelah mengubahnya.

## Langkah 4 — Hubungkan HP Android

1. Di HP: **Settings → About phone** → ketuk **Build number** 7 kali sampai
   muncul "You are now a developer".
2. **Settings → System → Developer options** → aktifkan **USB debugging**.
3. Sambungkan HP ke komputer via kabel USB.
4. Di HP akan muncul dialog "Allow USB debugging?" → centang *Always allow* → OK.

Verifikasi terdeteksi:

```powershell
adb devices
```

Harus muncul satu baris dengan status `device`. Kalau statusnya `unauthorized`,
dialog di HP belum disetujui. Kalau kosong, coba kabel lain — banyak kabel USB
hanya bisa mengecas, tidak mengirim data.

## Langkah 5 — Regenerate folder android/

**Wajib**, dan ini alasannya: folder `android/` yang ada sekarang dibuat 22 Juli,
sedangkan `react-native-purchases` baru dipasang 27 Juli. Pemeriksaan
memastikan tidak ada satu pun referensi ke `react-native-purchases` di dalamnya —
artinya modul nativenya tidak akan ikut ter-build.

Kalau langkah ini dilewati, gejalanya menyesatkan: aplikasi jalan, tapi
`Purchases.configure()` gagal dan log menampilkan *"native module is missing"*
padahal paketnya jelas terpasang di `package.json`.

Aman dilakukan — `/android` ada di `.gitignore`, jadi folder itu memang hasil
generate, bukan kode tulisan tangan:

```powershell
npx expo prebuild --platform android --clean
```

## Langkah 6 — Build dan pasang ke HP

```powershell
npx expo run:android
```

Build pertama lama (5–15 menit) karena Gradle mengunduh dependensinya. Build
berikutnya jauh lebih cepat.

Setelah selesai, aplikasi terpasang dan terbuka sendiri di HP.

## Langkah 7 — Pastikan yang berjalan memang benar

Tanpa `.env`, aplikasi berjalan di **mode simulasi** — itu wajar dan benar. Buka
Toko, beli sesuatu, dan entitlement-nya harus langsung diberikan.

Untuk memastikan modul native RevenueCat kini benar-benar ada (inti dari Langkah
5), cek autolinking-nya:

```powershell
Select-String -Path android\app\build\generated\autolinking\autolinking.json -Pattern "react-native-purchases"
```

Ada hasil = modul ter-link. Ini yang membedakan "gagal karena modul hilang" dari
"gagal karena kunci salah" nanti.

## Setelah ini: mengaktifkan pembelian sungguhan

Lihat bagian **Menyiapkan pembelian (RevenueCat)** di `README.md`. Ringkasnya:

1. Isi `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` (kunci `goog_...`) di `.env`.
2. Daftarkan product di Play Console dan entitlement di dashboard RevenueCat.
3. Daftarkan akun Gmail-mu sebagai **license tester** di Play Console → pembelian
   tes jadi gratis.
4. `npx expo run:android` lagi (perlu build ulang karena `.env` di-inline saat
   build, bukan dibaca saat runtime).

## Kalau tersandung

| Pesan error | Sebab & solusi |
|---|---|
| `Failed to resolve the Android SDK path` | `ANDROID_HOME` salah atau terminal belum di-restart. Ulangi Langkah 3. |
| `No connected devices` / `adb: no devices` | USB debugging belum aktif, dialog di HP belum disetujui, atau kabel hanya untuk mengecas. Ulangi Langkah 4. |
| `Failed to find Build Tools` / `platform 36` | SDK Platform 36 belum terpasang. Ulangi Langkah 2. |
| `Unsupported class file major version` | Gradle memakai Java 8. Pastikan `JAVA_HOME` menunjuk ke JDK Android Studio (`...\Android Studio\jbr`) atau ke `C:\Program Files\Microsoft\jdk-17.0.11.9-hotspot`. |
| `[iap] Store disabled: ... native module is missing` | Langkah 5 belum dijalankan. |
| `[iap] Store disabled: a SECRET key (sk_...)` | Kunci di `.env` salah jenis — pakai `goog_...`, bukan `sk_...`. |
| `SDK XML versions up to 3 but ... version 4 was encountered` + `IO exception while downloading manifest: Connection timed out` | **Aman diabaikan — build tetap berhasil.** Muncul karena `cmdline-tools` tidak terpasang, sehingga Gradle memakai pembaca SDK legacy yang tidak paham format XML baru lalu mencoba menghubungi `dl.google.com`. Paket yang dicarinya sudah ada di disk, jadi timeout itu tidak berakibat apa-apa. Ini **bukan** masalah jaringan atau proxy — jangan dikejar ke sana. Untuk menghilangkannya: SDK Manager → tab **SDK Tools** → centang **Android SDK Command-line Tools (latest)** → Apply. |

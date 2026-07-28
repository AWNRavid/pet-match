# Pet Match

Game match-3 bergaya Candy Crush dengan hewan peliharaan, dibuat dengan React Native (Expo) untuk Android & iOS.

Target pemain: **anak sekolah dasar**. Keputusan desain dan monetisasi mengikuti batasan itu — lihat bagian [Monetisasi](#monetisasi-fase-berikutnya).

## Status saat ini — Fase 2 hampir selesai

| Bagian | Status |
|---|---|
| Engine match-3 (murni TypeScript, teruji) | Selesai |
| Render Skia + 6 hewan vektor | Selesai |
| Gesture swipe & tap | Selesai |
| Animasi papan (geser, hancur, jatuh, bounce-back) | Selesai |
| Booster (roket, bom, pelangi) | Selesai |
| 20 level + progres tersimpan (MMKV) | Selesai |
| Sistem nyawa + regenerasi + entitlements | Selesai |
| Partikel saat hewan hancur | Selesai |
| Infrastruktur suara (file audio menyusul) | Selesai — lihat `assets/sounds/README.md` |
| Inventaris booster (tap booster → tap hewan) | Selesai |
| Optimasi performa cascade (HP kelas bawah) | Ditunda |
| Age gate, iklan, IAP, backend | Fase 3 |

**212 unit test** menjaga engine, keseimbangan level, nyawa, suara, timing animasi, booster, dan inventaris.

### Inventaris booster

Booster (roket, bom, pelangi) bisa disimpan dan dipakai kapan saja: tap booster di baris bawah papan, lalu tap hewan untuk meledakkannya di situ. Memakai booster **tidak** menghabiskan langkah — ini hadiah, bukan pengorbanan.

Sumber booster gratis: hadiah 3 bintang, hadiah harian, dan (nanti di Fase 3) rewarded ad. `applyBooster` di [resolver.ts](src/game/resolver.ts) adalah satu-satunya penambahan engine — memakai ulang jalur ledakan yang sudah ada, nol regresi pada 184 tes lama. Produk "Paket Sahabat" (via `dailyBoosterCount()`) menambah stok tanpa menyentuh logika permainan.

## Menjalankan

```bash
npm install
npm run verify        # tsc --noEmit && jest
npx expo run:android  # butuh Android SDK + emulator/perangkat
```

Aplikasi memakai modul native (Skia, MMKV, gesture-handler), jadi **Expo Go tidak bisa dipakai** — gunakan dev build (`expo run:android` / EAS Build).

## Arsitektur

```
src/
  game/      Engine murni — TANPA import React/React Native
    rng.ts         PRNG deterministik (mulberry32)
    board.ts       Pembuatan papan, swap, reshuffle
    matcher.ts     Deteksi match, penggabungan bentuk L/T
    gravity.ts     Jatuh & isi ulang
    resolver.ts    Loop cascade -> aliran event
    scoring.ts     Skor, multiplier, bintang
    pets.ts        Warna + siluet 6 hewan
    levels/        Definisi 20 level
  render/    Komponen Skia
  state/     Store zustand (game + progres)
  ui/        Layar
```

**Prinsip inti:** `src/game/` tidak mengimpor React sama sekali. Seluruh aturan permainan dapat diuji tanpa merender apa pun — dan di situlah bug match-3 biasanya bersembunyi.

**Aliran event, bukan hanya papan akhir.** `resolveBoard()` mengembalikan urutan event (`match` → `fall` → `spawn`) agar lapisan render bisa memutarnya sebagai animasi. Ini yang memisahkan logika dari tampilan.

## Aksesibilitas: warna + bentuk

Setiap hewan punya **warna unik DAN siluet unik**:

| Hewan | Warna | Siluet |
|---|---|---|
| Kucing | Oranye | Telinga segitiga runcing |
| Anjing | Cokelat | Telinga jatuh membulat |
| Kelinci | Merah muda | Telinga panjang tegak |
| Burung | Biru | Paruh + sayap |
| Kura-kura | Hijau | Heksagon cangkang |
| Hamster | Kuning | Bulat + pipi lebar |

Sekitar 8% anak laki-laki mengalami buta warna. Warna saja tidak cukup — papan harus tetap terbaca ketika warna dilucuti.

## Jangkauan perangkat

Terverifikasi dari `android/gradle.properties` hasil prebuild:

```
android.minSdkVersion=24     → 96.6% perangkat Android (Android 7.0+)
android.targetSdkVersion=36  → wajib Google Play per 31 Agustus 2026
ios deploymentTarget=16.4    → >95% iPhone aktif (iPhone 8 ke atas)
```

`minSdk` menentukan **jangkauan**; `targetSdk` menentukan **kepatuhan**. Keduanya berbeda dan tidak saling meniadakan.

## Monetisasi (fase berikutnya)

Belum diimplementasikan. Desain yang direncanakan — dan alasannya:

Karena pembelinya **orang tua**, bukan anak, item habis-pakai (beli nyawa/booster berulang) tidak dipakai. Selain lemah secara komersial, pola itu yang ditindak regulator: FTC pernah mendenda Google $19 juta soal pembelian dalam aplikasi oleh anak-anak.

Sebagai gantinya, semua produk **non-consumable** (sekali bayar, selamanya):

| Produk | Fungsi |
|---|---|
| Nyawa Tanpa Batas | Menghapus waktu tunggu selamanya |
| Paket Sahabat | Nyawa tanpa batas + hapus iklan + 3 booster terisi ulang tiap hari |
| Hapus Iklan | Hanya menghapus iklan |

Aturan yang tidak boleh dilanggar:

- Setiap level **wajib bisa diselesaikan tanpa membeli apa pun** — dibuktikan dengan solver otomatis, bukan diasumsikan.
- **Tidak ada tawaran pembelian di layar kekalahan.** `ResultOverlay` sengaja hanya berisi Ulangi / Lanjut / Kembali.
- Setiap alur pembelian melewati **parental gate**.
- Anak (<13) masuk mode **nol iklan**; SDK iklan tidak pernah diinisialisasi.

### Menyiapkan pembelian (RevenueCat)

Secara bawaan toko berjalan dalam **mode simulasi**: layar toko berfungsi, "pembelian" langsung memberi entitlement secara lokal, dan **tidak butuh akun developer sama sekali**. Ini kondisi normal untuk pengembangan sehari-hari.

Untuk mengaktifkan pembelian sungguhan:

1. Ambil **public SDK key** di dashboard RevenueCat → Project Settings → API Keys. Yang dipakai hanya `appl_...` (iOS) dan `goog_...` (Android).

   > ⚠️ **Jangan pernah memasukkan secret key (`sk_...`) ke aplikasi.** Itu kredensial server yang bisa mengubah entitlement pelanggan mana pun. Nilai apa pun di `.env` di-inline ke bundle JS saat build dan bisa dibaca siapa saja yang memasang aplikasi. [`src/iap/config.ts`](src/iap/config.ts) menolak menjalankan toko jika menemukan kunci seperti itu.

2. Salin `.env.example` menjadi `.env` dan isi kuncinya. `.env` sudah diabaikan git.

3. Daftarkan **entitlement** di dashboard dengan id `unlimited_lives`, `remove_ads`, `daily_boosters`, lalu kaitkan product `friend_pack` ke ketiganya. Pemetaannya ada di [`src/iap/entitlementMapping.ts`](src/iap/entitlementMapping.ts) — dashboard yang menanggung kerumitan bundel, jadi bisa diubah tanpa merilis update.

4. Buat **development build** — IAP tidak bisa dites di Expo Go karena modul native-nya tidak ada di sana:

   ```bash
   npx expo run:android
   ```

**Mengetes pembelian tidak memerlukan uang.** Daftarkan akunmu sebagai *license tester* di Play Console (Android) atau pakai *Sandbox tester* (iOS), dan semua pembelian tes gratis. Yang berbayar hanya pendaftaran akun developer: Google Play $25 sekali, Apple $99/tahun.

Entitlement selalu berasal dari jawaban RevenueCat (`customerInfo`), bukan dari katalog lokal — sehingga refund dan langganan yang berakhir ikut dicabut, bukan hanya ditambahkan.

## Verifikasi

```bash
npm run verify                          # 318 tes + type check
npx expo export --platform android      # bundle Metro
grep SdkVersion android/gradle.properties
```

Cakupan tes engine: pola match L/T, cascade berantai, kekekalan tile saat gravitasi, pemulihan deadlock, determinisme RNG, dan jaminan papan awal selalu bisa dimainkan (1000 seed).

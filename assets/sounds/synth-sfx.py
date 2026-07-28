#!/usr/bin/env python3
"""Sintesis 8 efek suara game dari nol.

Kenapa sintesis dan bukan AI generatif: enam dari delapan cue di sini berdurasi
0,1-0,4 detik. Model text-to-audio dilatih untuk suara kompleks dan pada durasi
sependek itu cenderung menghasilkan noise floor plus ekor reverb yang harus
dibersihkan, dengan hasil yang tidak deterministik. Di sini nada dan durasi
adalah angka, jadi `cascade` bisa dijamin benar-benar `match` yang dinaikkan --
hubungan yang diminta README dan yang tidak bisa dijamin oleh dua generasi
terpisah. Keluarannya juga sepenuhnya milik pemilik project, tanpa pemeriksaan
lisensi komersial.

Hanya pustaka standar Python (`wave`, `math`, `array`) -- tanpa numpy, tanpa
dependensi baru.

File WAV ditulis ke folder sementara, lalu process-sfx.ps1 yang menangani
normalisasi puncak dan encoding MP3. Mastering tidak diduplikasi di sini karena
script itu sudah teruji.

Pemakaian:
    python assets/sounds/synth-sfx.py            # sintesis + proses jadi mp3
    python assets/sounds/synth-sfx.py --wav-only # hanya WAV, tidak memanggil ffmpeg
"""

from __future__ import annotations

import array
import math
import os
import subprocess
import sys
import tempfile
import wave

SAMPLE_RATE = 44100

# Puncak sintesis dijaga di bawah 1.0 supaya penjumlahan lapisan tidak clipping
# sebelum mastering. Puncak akhir diatur process-sfx.ps1, bukan di sini.
HEADROOM = 0.7

# ---------------------------------------------------------------------------
# Spesifikasi tiap cue.
#
# Semua angka yang menentukan karakter suara ada di sini supaya bisa di-tweak
# tanpa membaca kode sintesisnya. Durasi diturunkan dari tabel di README.md.
#
# Catatan `fall`: dibatasi 0,13 s karena useBoardAnimation.ts memanggilnya dengan
# minGapMs 140 -- klip yang lebih panjang akan bertumpuk dengan dirinya sendiri.
#
# Catatan `cascade`: rasio 1.19 (~3 semitone) dipilih agar sejalan dengan
# pitchForStep() di soundLogic.ts yang menaikkan 12% per langkah. Ini disintesis
# dari spesifikasi `match` yang sama, bukan digenerate terpisah, karena playback
# TIDAK mengubah pitch: playSound() hanya menyetel volume, jadi kenaikan nada
# harus sudah ada di dalam filenya.
# ---------------------------------------------------------------------------
SPECS = {
    "match": {"freq": 660.0, "dur": 0.22},
    "cascade": {"freq": 660.0 * 1.19, "dur": 0.20},
    "booster": {"f0": 300.0, "f1": 900.0, "dur": 0.38},
    "fall": {"dur": 0.13},
    "win": {"notes": [523.25, 659.25, 783.99, 1046.50], "dur": 1.10},
    # Turun G4 -> F4: MAJOR 2nd (2 semitone). Angka ini penting dan sempat salah.
    #
    # Versi pertama memakai G4 -> E4, yang saya sebut "interval mayor" -- itu
    # keliru: 12*log2(392/329.63) = 3,00 semitone, yaitu MINOR 3rd, justru
    # interval yang paling terdengar sedih. README melarang cue ini terdengar
    # menghukum, jadi itu kesalahan yang membalik maksudnya.
    #
    # Major 3rd turun dari G4 akan mendarat di Eb4, nada di luar kunci C mayor
    # yang dipakai `win` (C-E-G-C), sehingga terdengar asing. Turun major 2nd ke
    # F4 tetap di dalam kunci, jaraknya kecil, dan terasa menetap alih-alih jatuh.
    "lose": {"notes": [391.99, 349.23], "dur": 0.90},
    "tap": {"freq": 420.0, "dur": 0.10},
    # 0.46 dan bukan 0.55: README membatasi efek pada 0,5 s, dan versi pertama
    # meleset ke 0,54 s karena nada terakhir dipanjangkan sebagai penutup.
    "star": {"notes": [880.0, 1108.73, 1318.51], "dur": 0.46},
}

# ---------------------------------------------------------------------------
# Musik latar.
#
# Empat loop: menu, plus satu per tier pet pool (level 1-5, 6-12, 13-20). Tier
# adalah satu-satunya struktur nyata di data level -- semua level 8x8 dan tidak
# ada tema atau dunia.
#
# Tier belakang dibuat makin TENANG, bukan makin ramai. Itu sengaja dan berlawanan
# dengan kebiasaan: komentar di src/game/levels/index.ts mencatat bahwa satu
# playthrough level 1 mencetak ~19.800 poin sementara level 20 hanya ~1.700, karena
# papan enam-hewan jauh lebih jarang menghasilkan cascade. Permainan belakangan
# lebih sepi dan lebih hati-hati, jadi musik yang meningkat intensitasnya akan
# melawan permainannya sendiri -- dan melawan aturan tertulis di README yang
# melarang menciptakan tekanan.
#
# Batasan yang mengikat keempatnya:
#
# - PENTATONIK C mayor, harmoni jarang. pitchForStep() menaikkan pop `match`
#   sampai 1,6x dalam rasio non-temperamen, jadi triad padat di oktaf yang sama
#   akan bertabrakan. Bed pentatonik menjadikan sweep itu ornamen, bukan disonansi.
# - TANPA bobot di bawah ~150 Hz. README: speaker HP murah mendistorsi bass jauh
#   lebih cepat, dan pengujian harus di volume penuh di HP murni. Nada terendah di
#   sini G3 (196 Hz).
# - TANPA drum atau perkusi tajam, selaras "hindari suara mengagetkan" dan
#   vokabuler SFX yang sudah ada (mallet, chime, sparkle).
# - TANPA accelerando atau ostinato menegang. Tidak ada timer di game ini.
# - declick() TIDAK dipakai. Fade 3 ms di kedua ujung akan menciptakan jeda yang
#   terdengar tepat di titik loop.
# ---------------------------------------------------------------------------

# Pentatonik C mayor pada dua oktaf. Tanpa nada ke-4 dan ke-7, yang menghilangkan
# semitone dan tritone -- itulah kenapa skala ini tidak pernah terdengar tegang
# betapapun nada-nadanya ditumpuk.
C_PENTA = {
    "G3": 196.00,
    "A3": 220.00,
    "C4": 261.63,
    "D4": 293.66,
    "E4": 329.63,
    "G4": 392.00,
    "A4": 440.00,
    "C5": 523.25,
    "D5": 587.33,
    "E5": 659.25,
    "G5": 784.00,
}

MUSIC_SPECS = {
    # Menu: tempat anak memilih level, dan tempat ia kembali setelah kalah. Paling
    # hangat dari keempatnya, tapi tetap tenang.
    "music-menu": {
        "bpm": 72.0,
        "bars": 8,
        "beats_per_bar": 4,
        # Melodi per bar sebagai (beat, nada, panjang-dalam-beat).
        "melody": [
            [(0.0, "G4", 1.5), (1.5, "E4", 1.0), (2.5, "C5", 1.5)],
            [(0.0, "D5", 1.5), (1.5, "C5", 1.0), (2.5, "A4", 1.5)],
            [(0.0, "E5", 1.5), (1.5, "D5", 1.0), (2.5, "G4", 1.5)],
            [(0.0, "C5", 2.0), (2.0, "A4", 2.0)],
        ],
        "bass": ["C4", "A3", "G3", "C4"],
        "pad_note": "C4",
    },
    # Level 1-5: papan empat-hewan, cascade sering. Sedikit lebih hidup.
    "music-level-easy": {
        "bpm": 76.0,
        "bars": 8,
        "beats_per_bar": 4,
        "melody": [
            [(0.0, "C5", 1.0), (1.0, "D5", 1.0), (2.0, "E5", 1.0), (3.0, "D5", 1.0)],
            [(0.0, "C5", 1.0), (1.0, "A4", 1.0), (2.0, "G4", 2.0)],
            [(0.0, "E5", 1.0), (1.0, "G5", 1.0), (2.0, "E5", 1.0), (3.0, "C5", 1.0)],
            # Nota penutup 2,8 beat, bukan 2,0: berakhir MELEWATI batas bar sehingga
            # ekornya terbungkus ke awal loop. Versi 2,0 beat berakhir tepat di batas
            # dan ekor envelope-nya sudah nol di sana -- terukur sebagai RMS 0,0010
            # di 20 ms terakhir, yang terdengar sebagai sendatan tiap putaran.
            [(0.0, "D5", 2.0), (2.0, "C5", 2.8)],
        ],
        "bass": ["C4", "G3", "A3", "G3"],
        "pad_note": "G3",
    },
    # Level 6-12: nada lebih panjang, lebih lapang.
    "music-level-mid": {
        "bpm": 68.0,
        "bars": 8,
        "beats_per_bar": 4,
        "melody": [
            [(0.0, "A4", 2.0), (2.0, "C5", 2.0)],
            [(0.0, "D5", 2.5), (2.5, "A4", 1.5)],
            [(0.0, "G4", 2.0), (2.0, "E4", 2.0)],
            [(0.0, "C5", 3.0)],
        ],
        "bass": ["A3", "G3", "C4", "G3"],
        "pad_note": "A3",
    },
    # Level 13-20: paling lapang, hampir drone. Mengikuti permainan yang paling
    # sepi, bukan melawannya.
    "music-level-hard": {
        "bpm": 62.0,
        "bars": 8,
        "beats_per_bar": 4,
        "melody": [
            [(0.0, "C5", 3.0)],
            [(0.0, "G4", 3.5)],
            [(0.0, "D5", 3.0)],
            [(0.0, "E4", 3.5)],
        ],
        "bass": ["C4", "C4", "G3", "G3"],
        "pad_note": "C4",
    },
}


# ---------------------------------------------------------------------------
# Blok bangunan. Semuanya fungsi murni atas daftar float dalam rentang [-1, 1].
# ---------------------------------------------------------------------------

def n_samples(dur: float) -> int:
    return int(SAMPLE_RATE * dur)


def silence(dur: float) -> list[float]:
    return [0.0] * n_samples(dur)


def triangle(freq: float, dur: float, phase: float = 0.0) -> list[float]:
    """Gelombang triangle.

    Dipilih daripada square untuk nada bernada: harmoniknya jatuh jauh lebih
    cepat, sehingga tidak terdengar tajam. README melarang suara mengagetkan
    untuk pemain usia SD.
    """
    out = []
    for i in range(n_samples(dur)):
        t = i / SAMPLE_RATE
        x = (freq * t + phase) % 1.0
        out.append(4.0 * abs(x - 0.5) - 1.0)
    return out


def sine(freq: float, dur: float) -> list[float]:
    return [math.sin(2.0 * math.pi * freq * (i / SAMPLE_RATE)) for i in range(n_samples(dur))]


def sweep(f0: float, f1: float, dur: float) -> list[float]:
    """Sine dengan frekuensi naik linear.

    Fase diintegrasikan, bukan dihitung per sampel dari frekuensi sesaat --
    cara naif itu menghasilkan diskontinuitas fase yang berbunyi seperti klik.
    """
    out = []
    phase = 0.0
    total = n_samples(dur)
    for i in range(total):
        freq = f0 + (f1 - f0) * (i / total)
        phase += 2.0 * math.pi * freq / SAMPLE_RATE
        out.append(math.sin(phase))
    return out


def noise(dur: float, seed: int = 12345) -> list[float]:
    """Derau putih deterministik.

    LCG sederhana, bukan `random`, supaya keluaran identik tiap kali dijalankan.
    Aset yang berubah tiap regenerasi menyulitkan perbandingan saat tweaking.
    """
    out = []
    state = seed
    for _ in range(n_samples(dur)):
        state = (1103515245 * state + 12345) & 0x7FFFFFFF
        out.append((state / 0x3FFFFFFF) - 1.0)
    return out


def lowpass(samples: list[float], alpha: float) -> list[float]:
    """Low-pass satu kutub. `alpha` kecil = lebih gelap.

    Derau mentah terdengar seperti desis radio; ini yang mengubahnya jadi
    gemerisik lembut.
    """
    out = []
    prev = 0.0
    for s in samples:
        prev += alpha * (s - prev)
        out.append(prev)
    return out


def env_perc(samples: list[float], attack: float = 0.004, curve: float = 3.0) -> list[float]:
    """Envelope perkusif: attack cepat, decay eksponensial.

    Bentuk inilah yang membuat sesuatu terdengar "dipetik" atau "di-pop" alih-alih
    seperti nada organ yang dinyalakan lalu dimatikan.
    """
    total = len(samples)
    if total == 0:
        return []
    a = max(1, int(SAMPLE_RATE * attack))
    out = []
    for i, s in enumerate(samples):
        if i < a:
            gain = i / a
        else:
            progress = (i - a) / max(1, total - a)
            gain = (1.0 - progress) ** curve
        out.append(s * gain)
    return out


def blend(*layers: list[float]) -> list[float]:
    """Menjumlahkan lapisan, dipanjangkan ke lapisan terpanjang."""
    if not layers:
        return []
    length = max(len(layer) for layer in layers)
    out = [0.0] * length
    for layer in layers:
        for i, s in enumerate(layer):
            out[i] += s
    return out


def gain(samples: list[float], factor: float) -> list[float]:
    return [s * factor for s in samples]


def seq(*parts: list[float]) -> list[float]:
    out: list[float] = []
    for part in parts:
        out.extend(part)
    return out


def overlay_at(base: list[float], layer: list[float], offset_s: float) -> list[float]:
    """Menempelkan `layer` ke `base` mulai detik ke-`offset_s`, memperpanjang bila perlu."""
    start = n_samples(offset_s)
    needed = start + len(layer)
    out = list(base) + [0.0] * max(0, needed - len(base))
    for i, s in enumerate(layer):
        out[start + i] += s
    return out


def normalise(samples: list[float], peak: float = HEADROOM) -> list[float]:
    """Menskalakan agar puncaknya tepat `peak`. Mencegah clipping saat menjumlahkan."""
    current = max((abs(s) for s in samples), default=0.0)
    if current == 0.0:
        return samples
    return gain(samples, peak / current)


def declick(samples: list[float], fade_s: float = 0.003) -> list[float]:
    """Fade-in/out sangat pendek.

    Gelombang yang berhenti di tengah siklus menghasilkan klik. Fade di kedua
    ujung menghilangkannya tanpa terdengar mengubah suaranya.
    """
    total = len(samples)
    f = min(int(SAMPLE_RATE * fade_s), total // 2)
    if f <= 0:
        return samples
    out = list(samples)
    for i in range(f):
        g = i / f
        out[i] *= g
        out[total - 1 - i] *= g
    return out


def write_wav(path: str, samples: list[float]) -> None:
    """Menulis PCM 16-bit mono."""
    data = array.array("h")
    for s in samples:
        clamped = max(-1.0, min(1.0, s))
        data.append(int(clamped * 32767))
    with wave.open(path, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(SAMPLE_RATE)
        handle.writeframes(data.tobytes())


# ---------------------------------------------------------------------------
# Cue.
# ---------------------------------------------------------------------------

def pluck(freq: float, dur: float, bright: float = 0.3) -> list[float]:
    """Nada bernada dengan harmonik ke-2 lemah.

    Sinus telanjang terdengar seperti tes pendengaran. Sedikit oktaf di atasnya
    memberi karakter tanpa membuatnya tajam.
    """
    fundamental = triangle(freq, dur)
    octave = gain(sine(freq * 2.0, dur), bright)
    return env_perc(blend(fundamental, octave))


def make_match(spec: dict) -> list[float]:
    """Pop lembut: nada dipetik plus transien sangat pendek untuk 'bibir' pop-nya."""
    body = pluck(spec["freq"], spec["dur"])
    # Klik singkat memberi kesan sesuatu benar-benar meletus, bukan hanya nada.
    click = env_perc(gain(lowpass(noise(0.012, seed=7), 0.45), 0.5), attack=0.0005, curve=2.0)
    return declick(normalise(blend(body, click)))


def make_cascade(spec: dict) -> list[float]:
    """Sama seperti match, dinaikkan ~3 semitone.

    Sengaja memakai jalur sintesis yang identik agar keduanya terdengar
    bersaudara -- hanya `freq` di SPECS yang berbeda.
    """
    return make_match(spec)


def make_booster(spec: dict) -> list[float]:
    """Whoosh naik plus kilau.

    Sweep, bukan ledakan: README melarang transien tajam. Derau tersaring
    memberi 'angin', sweep memberi arah naik.
    """
    body = env_perc(sweep(spec["f0"], spec["f1"], spec["dur"]), attack=0.02, curve=2.0)
    air = env_perc(gain(lowpass(noise(spec["dur"], seed=99), 0.25), 0.35), attack=0.03, curve=2.5)
    sparkle = gain(env_perc(sine(1600.0, spec["dur"] * 0.5), attack=0.01, curve=4.0), 0.25)
    return declick(normalise(blend(body, air, sparkle)))


def make_fall(spec: dict) -> list[float]:
    """Gemerisik sangat pelan.

    Low-pass agresif supaya menjadi gemerisik, bukan desis. VOLUMES.fall sudah
    0.35 di kode, jadi cue ini memang dimaksudkan hampir tak terdengar.
    """
    body = lowpass(noise(spec["dur"], seed=4242), 0.12)
    return declick(normalise(env_perc(body, attack=0.008, curve=2.0), peak=0.5))


def make_win(spec: dict) -> list[float]:
    """Arpeggio mayor naik -- riang tanpa jadi fanfare.

    Nada saling bertumpang sedikit sehingga terdengar seperti satu frasa,
    bukan empat bunyi terpisah.
    """
    step = spec["dur"] / (len(spec["notes"]) + 1)
    out: list[float] = []
    for index, freq in enumerate(spec["notes"]):
        note = pluck(freq, step * 2.0, bright=0.35)
        # Nada terakhir dibiarkan penuh sebagai penutup.
        if index == len(spec["notes"]) - 1:
            note = pluck(freq, step * 2.6, bright=0.45)
        out = overlay_at(out, note, step * index)
    return declick(normalise(out))


def make_lose(spec: dict) -> list[float]:
    """Dua nada turun sedikit -- major 2nd, tetap di dalam kunci.

    Ini cue yang paling mudah salah, dan README paling tegas soal ini: 'jangan
    terdengar menghukum'. Anak yang baru kalah sudah cukup kecewa; suaranya harus
    mengajak mencoba lagi.

    Interval dipilih dengan sengaja -- lihat catatan di SPECS. Turun hanya dua
    semitone terasa seperti menghela napas, bukan jatuh. Nada kedua dibiarkan
    meluruh panjang agar terasa menetap, bukan memutus.
    """
    first, second = spec["notes"]
    a = pluck(first, spec["dur"] * 0.45, bright=0.2)
    b = pluck(second, spec["dur"] * 0.7, bright=0.25)
    out = overlay_at(list(a), b, spec["dur"] * 0.3)
    return declick(normalise(out))


def make_tap(spec: dict) -> list[float]:
    """Tik teredam. Nada rendah, decay sangat cepat, tanpa harmonik terang."""
    body = env_perc(triangle(spec["freq"], spec["dur"]), attack=0.001, curve=5.0)
    thud = env_perc(gain(lowpass(noise(0.02, seed=555), 0.3), 0.4), attack=0.0005, curve=3.0)
    return declick(normalise(blend(body, thud), peak=0.6))


def make_star(spec: dict) -> list[float]:
    """Kilau naik -- cue paling memuaskan, momen hadiah utama.

    Tiga nada cepat berurutan plus harmonik oktaf pada tiap nada, memberi
    kualitas 'berkilau' yang tidak didapat dari nada tunggal.
    """
    step = spec["dur"] / (len(spec["notes"]) + 1.5)
    out: list[float] = []
    for index, freq in enumerate(spec["notes"]):
        dur = step * (2.4 if index == len(spec["notes"]) - 1 else 1.6)
        note = blend(pluck(freq, dur, bright=0.5), gain(pluck(freq * 2.0, dur * 0.7), 0.25))
        out = overlay_at(out, note, step * index)
    return declick(normalise(out))


BUILDERS = {
    "match": make_match,
    "cascade": make_cascade,
    "booster": make_booster,
    "fall": make_fall,
    "win": make_win,
    "lose": make_lose,
    "tap": make_tap,
    "star": make_star,
}


# ---------------------------------------------------------------------------
# Musik.
# ---------------------------------------------------------------------------

def mallet(freq: float, dur: float) -> list[float]:
    """Nada mallet lembut -- marimba/celeste, bukan piano.

    Harmonik ke-2 dan ke-3 yang lemah memberi kayu; attack agak lambat (12 ms)
    menjauhkannya dari transien tajam yang dilarang README.
    """
    body = blend(
        triangle(freq, dur),
        gain(sine(freq * 2.0, dur), 0.22),
        gain(sine(freq * 3.0, dur), 0.08),
    )
    return env_perc(body, attack=0.012, curve=2.6)


def soft_bass(freq: float, dur: float) -> list[float]:
    """Nada bawah yang tumpul.

    Sine murni, tanpa harmonik: apa pun di bawah ~200 Hz akan didistorsi speaker
    HP murah, jadi nada ini harus sesedikit mungkin membawa energi.
    """
    return env_perc(sine(freq, dur), attack=0.03, curve=1.8)


def build_loop(spec: dict) -> list[float]:
    """Menyusun loop dari melodi per-bar, bass, dan pad tipis.

    Dibangun ke akumulator berukuran pasti lalu dijumlahkan di tempat. Pola
    overlay_at() per-nota akan menyalin seluruh basis tiap panggilan -- kuadratik,
    dan untuk loop 26 detik itu berarti menit, bukan detik.

    Tidak ada declick() di sini dan itu penting: fade di kedua ujung akan
    menciptakan jeda yang terdengar tepat di titik sambungan loop. Batas loop harus
    sample-exact, dan native player yang menangani sambungannya.
    """
    bpm = spec["bpm"]
    beats_per_bar = spec["beats_per_bar"]
    bars = spec["bars"]
    beat_s = 60.0 / bpm
    bar_s = beat_s * beats_per_bar

    total = n_samples(bar_s * bars)
    out = [0.0] * total
    melody_bars = spec["melody"]
    bass_notes = spec["bass"]

    def mix_in(layer: list[float], offset_s: float, level: float) -> None:
        start = n_samples(offset_s)
        for i, s in enumerate(layer):
            index = start + i
            if index >= total:
                # Nada yang melewati akhir dibungkus ke awal, sehingga ekornya
                # menyambung ke putaran berikutnya alih-alih terpotong. Inilah yang
                # membuat sambungan loop tidak terdengar sebagai potongan.
                index -= total
            out[index] += s * level

    # Melodi dan bass keduanya berpola 4 bar, jadi loop 8 bar memainkannya dua kali.
    for bar in range(bars):
        bar_start = bar_s * bar
        pattern = melody_bars[bar % len(melody_bars)]
        for beat, note_name, length_beats in pattern:
            freq = C_PENTA[note_name]
            mix_in(mallet(freq, beat_s * length_beats), bar_start + beat_s * beat, 0.55)

        # Bass sedikit LEBIH panjang dari satu bar (1,05x) supaya ekornya bertumpang
        # dengan nota bass berikutnya, dan di bar terakhir terbungkus ke awal loop.
        # Versi 0,9x meninggalkan celah senyap di ujung setiap bar.
        bass_name = bass_notes[bar % len(bass_notes)]
        mix_in(soft_bass(C_PENTA[bass_name], bar_s * 1.05), bar_start, 0.30)

    # Pad tipis: dua sine berdetak lambat, memberi kesinambungan di antara nada
    # tanpa menambah harmoni yang bisa bertabrakan dengan sweep cascade.
    pad_freq = C_PENTA[spec["pad_note"]] * 2.0
    pad_dur = bar_s * bars
    pad = blend(
        gain(sine(pad_freq, pad_dur), 0.5),
        gain(sine(pad_freq * 1.005, pad_dur), 0.5),
    )
    for i, s in enumerate(pad[:total]):
        out[i] += s * 0.05

    return normalise(out, peak=HEADROOM)


MUSIC_BUILDERS = {name: build_loop for name in MUSIC_SPECS}


def main() -> int:
    wav_only = "--wav-only" in sys.argv
    here = os.path.dirname(os.path.abspath(__file__))
    raw_dir = os.path.join(tempfile.gettempdir(), "sfx-raw")
    os.makedirs(raw_dir, exist_ok=True)

    print(f"Menulis WAV ke {raw_dir}\n")
    print("  -- efek suara --")
    for cue, builder in BUILDERS.items():
        samples = builder(SPECS[cue])
        path = os.path.join(raw_dir, f"{cue}-raw.wav")
        write_wav(path, samples)
        peak = max((abs(s) for s in samples), default=0.0)
        print(f"  {cue:<17} {len(samples) / SAMPLE_RATE:.3f}s  puncak {peak:.2f}")

    print("\n  -- musik (loop) --")
    for name, builder in MUSIC_BUILDERS.items():
        samples = builder(MUSIC_SPECS[name])
        path = os.path.join(raw_dir, f"{name}-raw.wav")
        write_wav(path, samples)
        peak = max((abs(s) for s in samples), default=0.0)
        # Selisih sampel pertama vs terakhir adalah ukuran objektif kemulusan
        # sambungan loop: diskontinuitas di titik itulah yang berbunyi klik.
        seam = abs(samples[0] - samples[-1]) if samples else 0.0
        print(
            f"  {name:<17} {len(samples) / SAMPLE_RATE:.3f}s  puncak {peak:.2f}"
            f"  sambungan {seam:.4f}"
        )

    if wav_only:
        print(f"\nSelesai (WAV saja). File ada di {raw_dir}")
        return 0

    script = os.path.join(here, "process-sfx.ps1")
    print("\nMemanggil process-sfx.ps1 untuk normalisasi dan encoding MP3...\n")
    result = subprocess.run(
        [
            "powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass",
            "-File", script, "-RawDir", raw_dir, "-OutDir", here,
        ],
        check=False,
    )
    return result.returncode


if __name__ == "__main__":
    sys.exit(main())

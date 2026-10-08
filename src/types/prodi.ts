export type ProdiType = "informatika" | "bisnis-digital";

export interface ProdiConfig {
  id: ProdiType;
  name: string;
  slug: string;
  shortName: string;
  courseName: string;
  classes: string[];
  defaultClass: string;
  subTitle: string;
  description: string;
  templateFile?: {
    name: string;
    url: string;
    downloadName: string;
    size: string;
  };
  reportFormatNote: string;
  requiredComponents: string[];
}

export const PRODI_CONFIGS: Record<ProdiType, ProdiConfig> = {
  informatika: {
    id: "informatika",
    name: "S1 Informatika",
    slug: "informatika",
    shortName: "Informatika",
    courseName: "Algoritma Pemrograman 1",
    classes: ["IF-50-REG-04"],
    defaultClass: "IF-50-REG-04",
    subTitle: "Algoritma Pemrograman 1 - Kelas IF-50-REG-04",
    description:
      "Formulir pengumpulan tugas mandiri mingguan praktikum Algoritma Pemrograman 1 untuk mahasiswa Program Studi S1 Informatika.",
    templateFile: {
      name: "Template Laporan Praktikum Alpro Informatika 2026.docx",
      url: "/api/templates/informatika",
      downloadName: "Template_Laporan_Praktikum_Alpro_Informatika_2026.docx",
      size: "42 KB",
    },
    reportFormatNote:
      "Gunakan template resmi Microsoft Word (.docx) berikut untuk menyusun laporan praktikum Algoritma Pemrograman 1. Pastikan memuat 4 komponen wajib, lalu simpan atau ekspor berkas ke format PDF sebelum mengunggah.",
    requiredComponents: [
      "SS Code (Tangkapan Layar Kode Program)",
      "SS Terminal (Tangkapan Layar Output Eksekusi)",
      "Source Code (Teks Kode Program Asli)",
      "Penjelasan Program (Analisis & Logika Alur)",
    ],
  },
  "bisnis-digital": {
    id: "bisnis-digital",
    name: "S1 Bisnis Digital",
    slug: "bisnis-digital",
    shortName: "Bisnis Digital",
    courseName: "Basis Data",
    classes: ["05-01", "05-02", "05-05"],
    defaultClass: "05-01",
    subTitle: "Praktikum Basis Data - S1 Bisnis Digital",
    description:
      "Formulir pengumpulan tugas praktikum Sistem Basis Data untuk mahasiswa Program Studi S1 Bisnis Digital.",
    templateFile: {
      name: "Template Laporan Praktikum Basis Data 2026.docx",
      url: "/api/templates/basis-data",
      downloadName: "Template_Laporan_Praktikum_Basis_Data_2026.docx",
      size: "22 KB",
    },
    reportFormatNote:
      "Gunakan template resmi Microsoft Word (.docx) yang disediakan, lengkapi isi laporan sesuai panduan modul, lalu simpan atau ekspor ke format PDF sebelum mengunggah.",
    requiredComponents: [
      "Dasar Teori (Sesuai modul praktikum)",
      "Pembahasan Tugas Guided (Soal, jawaban, dan pembahasan)",
      "Pembahasan Tugas Unguided (Soal, jawaban, dan pembahasan)",
      "Ringkasan Materi (Bahasa sendiri, 200 - 300 kata)",
    ],
  },
};


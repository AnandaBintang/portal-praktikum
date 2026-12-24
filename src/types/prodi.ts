export type ProdiType = "informatika" | "bisnis-digital";

export interface ProdiConfig {
  id: ProdiType;
  name: string;
  slug: string;
  shortName: string;
  courseName: string;
  classes: string[];
  defaultClass: string;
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

// Nama prodi dan daftar kelas berasal dari pengaturan server (applySettings), dimuat sebelum render.
export const PRODI_CONFIGS: Record<ProdiType, ProdiConfig> = {
  informatika: {
    id: "informatika",
    name: "",
    slug: "informatika",
    shortName: "",
    courseName: "Algoritma Pemrograman 1",
    classes: [],
    defaultClass: "",
    description:
      "Formulir pengumpulan tugas mandiri mingguan praktikum Algoritma Pemrograman 1.",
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
    name: "",
    slug: "bisnis-digital",
    shortName: "",
    courseName: "Basis Data",
    classes: [],
    defaultClass: "",
    description:
      "Formulir pengumpulan tugas praktikum Sistem Basis Data.",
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


export interface AppSettings {
  semester: string;
  prodi: Record<ProdiType, { name: string; classes: string[] }>;
}

export let activeSemester = "";

export function applySettings(settings: AppSettings) {
  activeSemester = settings.semester;
  for (const config of Object.values(PRODI_CONFIGS)) {
    const { name, classes } = settings.prodi[config.id];
    config.name = name;
    config.shortName = name.replace(/^S1\s+/, "");
    config.classes = classes;
    config.defaultClass = classes[0] ?? "";
  }
}

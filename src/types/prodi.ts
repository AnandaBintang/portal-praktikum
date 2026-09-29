export type ProdiType = "informatika" | "bisnis-digital";

export interface ProdiConfig {
  id: ProdiType;
  name: string;
  slug: string;
  shortName: string;
  classes: string[];
  defaultClass: string;
  subTitle: string;
  description: string;
}

export const PRODI_CONFIGS: Record<ProdiType, ProdiConfig> = {
  informatika: {
    id: "informatika",
    name: "S1 Informatika",
    slug: "informatika",
    shortName: "Informatika",
    classes: ["IF-50-REG-04"],
    defaultClass: "IF-50-REG-04",
    subTitle: "Algoritma & Pemrograman 1 - Kelas IF-50-REG-04",
    description:
      "Formulir pengumpulan tugas mandiri mingguan praktikum Algoritma & Pemrograman 1 (Golang) untuk mahasiswa Program Studi S1 Informatika.",
  },
  "bisnis-digital": {
    id: "bisnis-digital",
    name: "S1 Bisnis Digital",
    slug: "bisnis-digital",
    shortName: "Bisnis Digital",
    classes: ["05-01", "05-02", "05-05"],
    defaultClass: "05-01",
    subTitle: "Algoritma & Pemrograman 1 - S1 Bisnis Digital",
    description:
      "Formulir pengumpulan tugas mandiri mingguan praktikum Algoritma & Pemrograman 1 (Golang) untuk mahasiswa Program Studi S1 Bisnis Digital.",
  },
};

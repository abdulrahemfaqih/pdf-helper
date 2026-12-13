import type { LucideIcon } from "lucide-react";
import {
  Crop,
  FileImage,
  FileOutput,
  Files,
  FileText,
  Image,
  ImageDown,
  Images,
  LayoutGrid,
  Minimize2,
  PenLine,
  RefreshCw,
  RotateCw,
  Scaling,
  Scissors,
} from "lucide-react";

export type ToolCategory = "pdf" | "photo";

export type ToolSlug =
  | "gabungkan-pdf"
  | "pisahkan-pdf"
  | "kompres-pdf"
  | "pdf-ke-word"
  | "word-ke-pdf"
  | "edit-pdf"
  | "pdf-ke-foto"
  | "foto-ke-pdf"
  | "putar-pdf"
  | "atur-pdf"
  | "kompres-foto"
  | "ubah-ukuran-foto"
  | "potong-foto"
  | "konversi-foto"
  | "heic-ke-jpg";

export interface ToolConfig {
  slug: ToolSlug;
  href: `/${ToolSlug}`;
  category: ToolCategory;
  title: string;
  description: string;
  icon: LucideIcon;
  acceptLabel: string;
  acceptExtensions: string[];
  multiple: boolean;
}

export const TOOLS_CONFIG: ToolConfig[] = [
  {
    slug: "gabungkan-pdf",
    href: "/gabungkan-pdf",
    category: "pdf",
    title: "Gabungkan PDF",
    description:
      "Satukan beberapa file PDF menjadi satu dokumen dengan batas ukuran opsional.",
    icon: Files,
    acceptLabel: "PDF",
    acceptExtensions: [".pdf"],
    multiple: true,
  },
  {
    slug: "pisahkan-pdf",
    href: "/pisahkan-pdf",
    category: "pdf",
    title: "Pisahkan PDF",
    description: "Ekstrak halaman tertentu atau pisah semua halaman PDF.",
    icon: Scissors,
    acceptLabel: "PDF",
    acceptExtensions: [".pdf"],
    multiple: false,
  },
  {
    slug: "kompres-pdf",
    href: "/kompres-pdf",
    category: "pdf",
    title: "Kompres PDF",
    description: "Perkecil ukuran file PDF dengan preset kualitas atau target KB/MB.",
    icon: Minimize2,
    acceptLabel: "PDF",
    acceptExtensions: [".pdf"],
    multiple: true,
  },
  {
    slug: "pdf-ke-word",
    href: "/pdf-ke-word",
    category: "pdf",
    title: "PDF ke Word",
    description: "Ubah dokumen PDF berbasis teks menjadi file DOCX.",
    icon: FileText,
    acceptLabel: "PDF",
    acceptExtensions: [".pdf"],
    multiple: false,
  },
  {
    slug: "word-ke-pdf",
    href: "/word-ke-pdf",
    category: "pdf",
    title: "Word ke PDF",
    description: "Konversi dokumen Word DOCX menjadi PDF siap cetak.",
    icon: FileOutput,
    acceptLabel: "DOCX",
    acceptExtensions: [".docx"],
    multiple: true,
  },
  {
    slug: "edit-pdf",
    href: "/edit-pdf",
    category: "pdf",
    title: "Edit PDF",
    description: "Tambahkan teks, tanda tangan, bentuk, dan gambar ke PDF.",
    icon: PenLine,
    acceptLabel: "PDF",
    acceptExtensions: [".pdf"],
    multiple: false,
  },
  {
    slug: "pdf-ke-foto",
    href: "/pdf-ke-foto",
    category: "pdf",
    title: "PDF ke Foto",
    description: "Render setiap halaman PDF menjadi gambar JPG atau PNG.",
    icon: Image,
    acceptLabel: "PDF",
    acceptExtensions: [".pdf"],
    multiple: false,
  },
  {
    slug: "foto-ke-pdf",
    href: "/foto-ke-pdf",
    category: "pdf",
    title: "Foto ke PDF",
    description: "Ubah gambar JPG, PNG, atau WebP menjadi satu file PDF.",
    icon: Images,
    acceptLabel: "JPG, PNG, WEBP",
    acceptExtensions: [".jpg", ".jpeg", ".png", ".webp"],
    multiple: true,
  },
  {
    slug: "putar-pdf",
    href: "/putar-pdf",
    category: "pdf",
    title: "Putar PDF",
    description: "Putar orientasi halaman PDF secara global atau per halaman.",
    icon: RotateCw,
    acceptLabel: "PDF",
    acceptExtensions: [".pdf"],
    multiple: false,
  },
  {
    slug: "atur-pdf",
    href: "/atur-pdf",
    category: "pdf",
    title: "Atur PDF",
    description: "Ubah urutan, hapus, duplikat, atau sisipkan halaman PDF.",
    icon: LayoutGrid,
    acceptLabel: "PDF",
    acceptExtensions: [".pdf"],
    multiple: false,
  },
  {
    slug: "kompres-foto",
    href: "/kompres-foto",
    category: "photo",
    title: "Kompres Foto",
    description: "Perkecil ukuran foto ke target KB/MB atau atur kualitas langsung.",
    icon: ImageDown,
    acceptLabel: "JPG, PNG, WEBP",
    acceptExtensions: [".jpg", ".jpeg", ".png", ".webp"],
    multiple: true,
  },
  {
    slug: "ubah-ukuran-foto",
    href: "/ubah-ukuran-foto",
    category: "photo",
    title: "Ubah Ukuran Foto",
    description: "Skalakan foto dalam piksel, persen, atau cm dengan kunci rasio.",
    icon: Scaling,
    acceptLabel: "JPG, PNG, WEBP",
    acceptExtensions: [".jpg", ".jpeg", ".png", ".webp"],
    multiple: true,
  },
  {
    slug: "potong-foto",
    href: "/potong-foto",
    category: "photo",
    title: "Potong Foto",
    description: "Potong dan ubah ukuran foto presisi dengan bingkai rasio terkunci.",
    icon: Crop,
    acceptLabel: "JPG, PNG, WEBP",
    acceptExtensions: [".jpg", ".jpeg", ".png", ".webp"],
    multiple: false,
  },
  {
    slug: "konversi-foto",
    href: "/konversi-foto",
    category: "photo",
    title: "Konversi Format",
    description: "Ubah banyak foto sekaligus antara format JPG, PNG, dan WebP.",
    icon: RefreshCw,
    acceptLabel: "JPG, PNG, WEBP",
    acceptExtensions: [".jpg", ".jpeg", ".png", ".webp"],
    multiple: true,
  },
  {
    slug: "heic-ke-jpg",
    href: "/heic-ke-jpg",
    category: "photo",
    title: "HEIC ke JPG",
    description: "Ubah foto HEIC/HEIF menjadi JPG atau PNG langsung di Web Worker.",
    icon: FileImage,
    acceptLabel: "HEIC, HEIF",
    acceptExtensions: [".heic", ".heif"],
    multiple: true,
  },
];

export const PDF_TOOLS = TOOLS_CONFIG.filter((tool) => tool.category === "pdf");
export const PHOTO_TOOLS = TOOLS_CONFIG.filter(
  (tool) => tool.category === "photo"
);

export function getToolBySlug(slug: ToolSlug): ToolConfig {
  const found = TOOLS_CONFIG.find((tool) => tool.slug === slug);
  if (!found) {
    throw new Error(`Tool config not found for slug: ${slug}`);
  }
  return found;
}

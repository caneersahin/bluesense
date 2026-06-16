import type { MetadataRoute } from "next";

// /manifest.webmanifest olarak sunulur; Next bağlantısını otomatik ekler.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BlueSense Home",
    short_name: "BlueSense",
    description: "Akıllı ev paneli: sıcaklık, nem ve priz kontrolü",
    start_url: "/",
    display: "standalone",
    background_color: "#0b1220",
    theme_color: "#0b1220",
    orientation: "portrait",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DeLoCo Training",
    short_name: "DeLoCo",
    description: "Personal training, check-ins, and progress tracking with DeLoCo Training.",
    id: "/client", // Preserve the identity of installations from the previous manifest.
    start_url: "/open",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#EEF0EA",
    theme_color: "#26302A",
    icons: [
      { src: "/app-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/app-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/app-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

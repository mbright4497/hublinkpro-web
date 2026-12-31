import type { MetadataRoute } from "next";

// HubLinkPro itself as an installable app. Each Channel has its own manifest under /channel/[slug].
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "HubLinkPro",
    short_name: "HubLinkPro",
    description: "Local pros, verified work, your neighborhood.",
    start_url: "/?source=app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#061021",
    theme_color: "#061021",
    icons: [{ src: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  };
}

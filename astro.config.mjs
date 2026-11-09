// @ts-check

import mdx from "@astrojs/mdx";
import sitemap from "@astrojs/sitemap";
import { defineConfig } from "astro/config";
import rehypeKatex from "rehype-katex";
import remarkMath from "remark-math";

// https://astro.build/config
export default defineConfig({
    site: "https://maxwen.dev",
    integrations: [mdx(), sitemap()],
    markdown: {
        // Render LaTeX: $inline$ and $$display$$ math in .md and .mdx files
        remarkPlugins: [remarkMath],
        rehypePlugins: [rehypeKatex],
    },
});

// Place any global data in this file.
// You can import this data from anywhere in your site by using the `import` keyword.

export const SITE_TITLE = "Max Wen";
export const SITE_DESCRIPTION =
    "Hi! I'm Max, a student developer and researcher studying at Carnegie Mellon University in Pittsburgh, Pennsylvania.";

export const LINKS = {
    github: { label: "GitHub", href: "https://github.com/tentype" },
    linkedin: {
        label: "LinkedIn",
        href: "https://www.linkedin.com/in/max-wen/",
    },
    rss: { label: "RSS", href: "/rss.xml" },
    email: { label: "Contact", href: "/#contact" },
} as const;

export type LinkName = keyof typeof LINKS;

import * as React from "react";
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";

export const THEMES = ["light", "dark", "moonlight"] as const;
export type Theme = (typeof THEMES)[number];

export type ThemeSetting = Theme | "system";

// WikiRun (Vite, no Next.js router): the upstream per-route forced themes relied on
// next/navigation's usePathname, which does not exist here, so that lookup was removed.

export function ThemeProvider({
  children,
  forcedTheme,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider
      forcedTheme={forcedTheme}
      attribute="class"
      defaultTheme="system"
      enableSystem
      themes={[...THEMES]}
      disableTransitionOnChange
      {...props}
    >
      <ThemeColorSync />
      {children}
    </NextThemesProvider>
  );
}

function toRgb(color: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d");
  if (!ctx) return color;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `rgb(${r}, ${g}, ${b})`;
}

function ThemeColorSync() {
  const { theme, setTheme, resolvedTheme, forcedTheme } = useTheme();

  // A visitor who picked the retired cream theme lands on light instead of an unknown class.
  React.useEffect(() => {
    if (theme && theme !== "system" && !(THEMES as readonly string[]).includes(theme)) setTheme("light");
  }, [theme, setTheme]);

  React.useEffect(() => {
    if (!resolvedTheme) return;
    const frame = requestAnimationFrame(() => {
      const color = toRgb(getComputedStyle(document.body).backgroundColor);
      let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]:not([media])');
      if (!meta) {
        meta = document.createElement("meta");
        meta.name = "theme-color";
        document.head.appendChild(meta);
      }
      meta.content = color;
    });
    return () => cancelAnimationFrame(frame);
  }, [resolvedTheme, forcedTheme]);

  return null;
}

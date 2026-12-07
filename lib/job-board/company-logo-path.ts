// Client-safe: the logo file pattern and the path a logo is served at (lib/job-board/company-logos.ts stores them).
export const LOGO_FILE = /^[a-f0-9]{32}\.(png|jpg|webp)$/;

/** The path a logo is served at, or null when there is none (or the stored value isn't a logo file). */
export function companyLogoPath(file: string | null | undefined) {
  return file && LOGO_FILE.test(file) ? `/company-logos/${file}` : null;
}

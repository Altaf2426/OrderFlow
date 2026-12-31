import { initials } from '../../utils/format';

const palette = ['#d8ece9', '#e6eefb', '#f6ead7', '#ece4f4', '#e3efdc', '#f5e1e1'];
const ink = ['#0c6a66', '#2a4f95', '#8a5206', '#5b3b86', '#3a6b25', '#8f3030'];

/** Category-tinted monogram used instead of product photos (the API has no images). Decorative: hidden from screen readers. */
export function ProductTile({ name, category, className = '' }: { name: string; category: string; className?: string }) {
  let h = 0;
  for (const ch of category) h = (h * 31 + ch.charCodeAt(0)) % palette.length;
  return (
    <div aria-hidden="true" className={`flex items-center justify-center text-2xl font-semibold tracking-wide ${className}`}
      style={{ backgroundColor: palette[h], color: ink[h] }}>
      {initials(name)}
    </div>
  );
}

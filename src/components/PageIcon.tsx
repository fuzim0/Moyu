import type { CSSProperties, ReactNode } from "react";

export function isImageIcon(value: string | undefined | null): boolean {
  return Boolean(value && value.startsWith("data:image/"));
}

export function PageIcon({
  value,
  fallback = "📄",
  size = 16,
  className = "",
  style,
}: {
  value?: string | null;
  fallback?: ReactNode;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  if (isImageIcon(value)) {
    return (
      <img
        className={`page-icon-img ${className}`.trim()}
        src={value!}
        alt=""
        style={{ width: size, height: size, ...style }}
        draggable={false}
      />
    );
  }
  return (
    <span
      className={`page-icon-emoji ${className}`.trim()}
      style={{ fontSize: Math.max(11, size * 0.82), lineHeight: 1, ...style }}
    >
      {value || fallback}
    </span>
  );
}

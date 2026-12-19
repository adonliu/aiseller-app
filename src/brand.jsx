import { tr } from "../shared/locale.mjs";
import React from "react";
import { Layers3, Check } from "lucide-react";
import { markets } from "./data";
export const palette = [
  ["#6455dc", "#eeeaff", "紫罗兰"],
  ["#11816b", "#d8f5eb", "松石绿"],
  ["#dd6027", "#ffeadb", "橘红"],
  ["#3474d4", "#e1eeff", "海蓝"],
  ["#c33c78", "#ffe5f0", "玫红"],
  ["#514947", "#e8e6df", "石墨"],
];
export const colorOf = (p) =>
  palette[p.color] ||
  palette[
    p.demo
      ? 0
      : Array.from(p.name || "?").reduce((a, x) => a + x.charCodeAt(0), 0) %
        palette.length
  ];
export const marketOf = (p) => p.market || markets[0];
export const pstyle = (p) => ({
  "--ink": colorOf(p)[0],
  "--tint": colorOf(p)[1],
});
export function Badge({ p, size = 29 }) {
  return (
    <span
      className="pMark"
      style={{
        ...pstyle(p),
        width: size,
        height: size,
        borderRadius: size * 0.29,
        fontSize: size * 0.52,
      }}
    >
      {p.demo ? (
        <Layers3 size={size * 0.59} />
      ) : (
        Array.from(p.name.trim())[0]?.toUpperCase() || "+"
      )}
    </span>
  );
}
export function ProductLabel({ p }) {
  return (
    <span className="productLabel">
      <Badge p={p} size={23} />
      <b>{p.name}</b>
      {p.demo && <small>{tr("示例")}</small>}
    </span>
  );
}
export function Colors({ p, change }) {
  return (
    <div className="row swatches">
      {palette.map(([color, , label], i) => (
        <button
          key={color}
          title={tr(label)}
          aria-pressed={color === colorOf(p)[0]}
          style={{ background: color }}
          onClick={() => change(i)}
        >
          {color === colorOf(p)[0] && <Check size={14} />}
        </button>
      ))}
    </div>
  );
}

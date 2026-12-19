import React from "react";

// Neutral development mark. No product icon assets ship in the source preview.
export function Logo() {
  return (
    <svg
      id="logo"
      viewBox="0 0 40 40"
      width="34"
      height="34"
      aria-hidden="true"
    >
      <rect width="40" height="40" rx="11" fill="#333" />
      <text
        x="20"
        y="29"
        textAnchor="middle"
        fontSize="26"
        fontWeight="700"
        fill="white"
      >
        A
      </text>
    </svg>
  );
}

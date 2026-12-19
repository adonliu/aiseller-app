import React from "react";
export function Flight() {
  return (
    <svg
      className="flight"
      viewBox="0 0 380 138"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <pattern id="ink" patternUnits="userSpaceOnUse" width="4" height="4">
          <path d="M0 1h1v1H0z" fill="#171716" />
        </pattern>
        <linearGradient id="wing" x2=".95" y2=".5">
          <stop stopColor="#ffdf47" />
          <stop offset="1" stopColor="#fff4aa" />
        </linearGradient>
        <path
          id="gleam"
          d="M0-9Q.9-.8 7 0 1 1 0 9-1 1-7 0-1-.9 0-9Z"
          fill="#21201a"
        />
      </defs>
      <path
        d="M9 101C44 75 88 117 122 77C134 60 112 51 105 68C92 103 150 107 190 74"
        stroke="#3d382a"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeDasharray="5 7"
      />
      <g
        stroke="#171713"
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d="M140 39 290 15 223 115 200 70Z" fill="url(#wing)" />
        <path d="M200 70 290 15 223 115Z" fill="#ffcf12" />
        <path d="M200 70 290 15 210 87Z" fill="url(#ink)" stroke="none" />
        <path d="M183 62 290 15 200 70 185 95Z" fill="#fffce6" />
        <path d="M185 95 200 70 208 85Z" fill="#171713" />
        <path d="M129 49l25 11m-14 7 16 7m91 27 13-19" />
      </g>
      <use href="#gleam" transform="translate(112 27) scale(1.2)" />
      <use href="#gleam" transform="translate(299 79) scale(1.5)" />
      <use href="#gleam" x="319" y="57" />
      <use href="#gleam" transform="translate(158 110) scale(.78)" />
      <circle cx="92" cy="39" r="2.4" fill="#ffbf00" />
      <circle cx="279" cy="97" r="3" fill="#ffbf00" />
    </svg>
  );
}

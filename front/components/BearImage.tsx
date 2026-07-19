"use client";

import { useState } from "react";

export function BearImage() {
  const [src, setSrc] = useState("/bear-original.png");

  return (
    <img
      className="bear-original-image"
      src={src}
      alt="NutriChat 卡通熊形象"
      onError={() => {
        if (src !== "/bear-fallback.svg") {
          setSrc("/bear-fallback.svg");
        }
      }}
    />
  );
}

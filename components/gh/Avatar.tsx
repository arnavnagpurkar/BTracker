"use client";

import React from "react";

interface AvatarProps {
  name: string;
  imageUrl?: string | null;
  hue: number;
  size: number;
  fontSize: number;
}

export default function Avatar({ name, imageUrl, hue, size, fontSize }: AvatarProps) {
  return (
    <span
      className="av"
      style={{
        width: size,
        height: size,
        fontSize,
        background: `hsl(${hue} 50% 36%)`,
        overflow: "hidden",
        position: "relative",
      }}
      aria-label={name}
    >
      <span aria-hidden="true">{name.trim()[0]?.toUpperCase() || "?"}</span>
      {imageUrl && (
        <img
          src={imageUrl}
          alt=""
          aria-hidden="true"
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
          }}
        />
      )}
    </span>
  );
}

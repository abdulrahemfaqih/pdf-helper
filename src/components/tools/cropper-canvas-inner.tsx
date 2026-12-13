"use client";

import Cropper, { type CropperProps } from "react-easy-crop";

export type EasyCropperCanvasProps = Partial<CropperProps> &
  Pick<CropperProps, "crop" | "zoom" | "aspect" | "onCropChange">;

export default function CropperCanvasInner({
  style = {},
  classes = {},
  mediaProps = {},
  cropperProps = {},
  keyboardStep = 0,
  minZoom = 1,
  maxZoom = 5,
  rotation = 0,
  cropShape = "rect",
  zoomSpeed = 0.4,
  restrictPosition = true,
  ...rest
}: EasyCropperCanvasProps) {
  return (
    <Cropper
      style={style}
      classes={classes}
      mediaProps={mediaProps}
      cropperProps={cropperProps}
      keyboardStep={keyboardStep}
      minZoom={minZoom}
      maxZoom={maxZoom}
      rotation={rotation}
      cropShape={cropShape}
      zoomSpeed={zoomSpeed}
      restrictPosition={restrictPosition}
      {...rest}
    />
  );
}

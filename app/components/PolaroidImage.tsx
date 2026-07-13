"use client";

import { useState, useRef, useCallback, useEffect, useId } from "react";
import Image from "next/image";
import { createPortal } from "react-dom";
import { motion, AnimatePresence, type Transition } from "motion/react";
import { useScrollLock } from "@/app/lib/useScrollLock";

let globalDragCounter = 100;

// One spring shared by every layer of the morph (frame, image, caption,
// rotation) so nothing drifts out of sync mid-animation
const morphSpring: Transition = {
  type: "spring",
  stiffness: 380,
  damping: 36,
  mass: 0.9,
};

const hoverSpring: Transition = {
  type: "spring",
  stiffness: 250,
  damping: 22,
};

interface PolaroidImageProps {
  src: string;
  /** smaller preview used for the grid thumbnail; src still loads in the zoom */
  thumbSrc?: string;
  alt: string;
  index: number;
  rotation?: number;
  aspect?: string;
  sizes?: string;
  theme?: "light" | "dark";
  objectFit?: "cover" | "contain";
  paperColor?: string;
  draggable?: boolean;
  onZIndexChange?: (z: number) => void;
}

export function PolaroidImage({
  src,
  thumbSrc,
  alt,
  index,
  rotation = 0,
  aspect = "4/5",
  sizes = "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw",
  theme = "light",
  objectFit = "cover",
  paperColor,
  draggable = false,
  onZIndexChange,
}: PolaroidImageProps) {
  const layoutId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [zoomWidth, setZoomWidth] = useState(0);
  const [mounted, setMounted] = useState(false);

  // Drag state
  const isDraggingRef = useRef(false);
  const [isDragActive, setIsDragActive] = useState(false);
  const [dragZIndex, setDragZIndex] = useState<number | undefined>(undefined);
  const [canDrag, setCanDrag] = useState(false);

  useEffect(() => {
    setMounted(true);
    // Disable drag on touch devices
    if (draggable) {
      const isTouch =
        "ontouchstart" in window || navigator.maxTouchPoints > 0;
      setCanDrag(!isTouch);
    }
  }, [draggable]);

  const handleClose = useCallback(() => setIsOpen(false), []);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, handleClose]);

  useScrollLock(isLocked);

  const handleDragStart = () => {
    isDraggingRef.current = true;
    setIsDragActive(true);
    const z = ++globalDragCounter;
    setDragZIndex(z);
    onZIndexChange?.(z);
  };

  const handleDragEnd = () => {
    // Reset isDraggingRef after a rAF delay so the click event fires first
    requestAnimationFrame(() => {
      isDraggingRef.current = false;
    });
    // Keep hover suppressed briefly after drop to prevent a "pop"
    setTimeout(() => {
      setIsDragActive(false);
    }, 150);
  };

  const handleClick = () => {
    // If we just finished dragging, consume the click
    if (isDraggingRef.current) {
      isDraggingRef.current = false;
      return;
    }
    if (isOpen) return;

    // Only the final size needs computing — the animation itself is fully
    // handled by the shared layoutId, no position math required
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad =
      vw >= 768 ? { top: 14, lr: 14, bot: 52 } : { top: 12, lr: 12, bot: 48 };
    const [aw, ah] = aspect.split("/").map(Number);

    const fromImg = 480 + pad.lr * 2;
    const fromVW = vw * 0.85;
    const fromVH = ((vh * 0.85 - pad.top - pad.bot) * aw) / ah + pad.lr * 2;
    setZoomWidth(Math.min(fromImg, fromVW, fromVH));
    setIsOpen(true);
    setIsLocked(true);
  };

  const isDark = theme === "dark";
  const darkCls = isDark ? " polaroid-dark" : "";
  const fitCls = objectFit === "contain" ? "object-contain" : "object-cover";
  const imageAreaStyle: React.CSSProperties = {
    aspectRatio: aspect,
    ...(paperColor ? { backgroundColor: paperColor } : {}),
  };
  const backdropColor = isDark
    ? "rgba(10, 8, 6, 0.92)"
    : "rgba(18, 16, 14, 0.88)";

  const caption = (
    <motion.p
      layoutId={`${layoutId}-cap`}
      transition={morphSpring}
      className="mt-2 text-right text-[10px] text-[#a09789] font-[family-name:var(--font-dm-sans)]"
      style={{ fontVariantNumeric: "tabular-nums" }}
    >
      No. {String(index + 1).padStart(3, "0")}
    </motion.p>
  );

  const thumbnail = (
    <motion.div
      // Hover lift lives here, on a wrapper, so the layoutId element below is
      // never measured with a transform Motion doesn't control
      whileHover={isDragActive ? undefined : { scale: 1.03, y: -6 }}
      transition={hoverSpring}
      style={{ pointerEvents: "auto" }}
    >
      <motion.div
        layoutId={layoutId}
        transition={morphSpring}
        onClick={handleClick}
        role="button"
        tabIndex={0}
        aria-label={`View photo ${index + 1}`}
        aria-haspopup="dialog"
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleClick();
          }
        }}
        className={`polaroid-frame${darkCls}`}
        style={{
          rotate: rotation,
          cursor: canDrag ? (isDragActive ? "grabbing" : "grab") : "zoom-in",
        }}
      >
        <motion.div
          layoutId={`${layoutId}-img`}
          transition={morphSpring}
          className="polaroid-image-area relative w-full overflow-hidden"
          style={imageAreaStyle}
        >
          <Image
            src={thumbSrc ?? src}
            alt={alt}
            fill
            draggable={false}
            className={fitCls}
            sizes={sizes}
          />
        </motion.div>
        {caption}
      </motion.div>
    </motion.div>
  );

  return (
    <>
      {/* Thumbnail — drag toggles via prop; the wrapper must always render,
          otherwise the layoutId elements remount and get stuck crossfading
          against their own unmounted ghost */}
      <motion.div
        drag={canDrag}
        dragMomentum={false}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        whileDrag={{ scale: 1.05 }}
        transition={{ type: "spring", stiffness: 300, damping: 25 }}
        style={{
          position: "relative",
          zIndex: dragZIndex,
          pointerEvents: "none",
        }}
      >
        {thumbnail}
      </motion.div>

      {/* Zoomed overlay — shares layoutId with the thumbnail, so Motion
          measures the real on-screen boxes and morphs between them */}
      {mounted &&
        createPortal(
          <AnimatePresence onExitComplete={() => setIsLocked(false)}>
            {isOpen && (
              <>
                <motion.div
                  key={`pb-${index}`}
                  className="fixed inset-0 z-[9998]"
                  style={{ backgroundColor: backdropColor }}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{
                    type: "tween",
                    duration: 0.35,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                />
                <div
                  key={`pl-${index}`}
                  className="fixed inset-0 z-[9999] flex items-center justify-center"
                  style={{ cursor: "zoom-out" }}
                  onClick={handleClose}
                >
                  <motion.div
                    layoutId={layoutId}
                    transition={morphSpring}
                    className={`polaroid-frame--zoomed${darkCls} outline-none`}
                    style={{ width: zoomWidth, cursor: "default" }}
                    initial={{ rotate: rotation }}
                    animate={{ rotate: 0 }}
                    exit={{ rotate: rotation }}
                    onClick={(e) => e.stopPropagation()}
                    role="dialog"
                    aria-modal="true"
                    aria-label={`Photo ${index + 1}`}
                    tabIndex={-1}
                    ref={(el) => el?.focus({ preventScroll: true })}
                  >
                    <motion.div
                      layoutId={`${layoutId}-img`}
                      transition={morphSpring}
                      className="polaroid-image-area relative w-full overflow-hidden"
                      style={imageAreaStyle}
                    >
                      {/* Thumb stays visible underneath while the full-res
                          image loads on top, so the morph never shows a blank */}
                      {thumbSrc && thumbSrc !== src && (
                        <Image
                          src={thumbSrc}
                          alt=""
                          aria-hidden
                          fill
                          className={fitCls}
                          sizes="90vw"
                        />
                      )}
                      <Image
                        src={src}
                        alt={alt}
                        fill
                        className={fitCls}
                        sizes="90vw"
                      />
                      <div className="polaroid-glare" />
                    </motion.div>
                    {caption}
                  </motion.div>
                </div>
              </>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}

import React, { useEffect, useRef, useCallback } from "react"
import PropTypes from "prop-types"
import { cn } from "@/lib/utils"
import { useDimensions } from "@/components/hooks/use-debounced-dimensions"

const PixelTrail = ({
  pixelSize = 20,
  fadeDuration = 500,
  delay = 0,
  className,
  pixelColor = "currentColor",
}) => {
  const containerRef = useRef(null)
  const canvasRef = useRef(null)
  const ctxRef = useRef(null)
  const rectRef = useRef(null)
  const dimensions = useDimensions(containerRef)

  // Keep track of active pixels to draw using a Map for O(1) lookups and updates
  const activePixels = useRef(new Map())
  const rafRef = useRef(null)
  const drawRef = useRef(null)

  const draw = useCallback(() => {
    rafRef.current = null
    if (typeof document !== "undefined" && document.hidden) return

    const canvas = canvasRef.current
    if (!canvas) return

    let ctx = ctxRef.current
    if (!ctx) {
      ctx = canvas.getContext("2d")
      ctxRef.current = ctx
    }
    if (!ctx) return

    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.fillStyle = pixelColor

    const now = performance.now()

    for (const [key, startTime] of activePixels.current.entries()) {
      const elapsed = now - startTime - delay
      if (elapsed < 0) continue

      const progress = Math.min(elapsed / fadeDuration, 1)
      const opacity = 1 - progress

      if (opacity <= 0) {
        activePixels.current.delete(key)
        continue
      }

      const [x, y] = key.split("-").map(Number)
      ctx.globalAlpha = opacity
      ctx.fillRect(x * pixelSize, y * pixelSize, pixelSize, pixelSize)
    }

    if (activePixels.current.size > 0 && !document.hidden) {
      rafRef.current = requestAnimationFrame(drawRef.current)
    }
  }, [pixelSize, fadeDuration, delay, pixelColor])

  useEffect(() => {
    drawRef.current = draw
  }, [draw])

  // Cache 2D context once on mount
  useEffect(() => {
    if (canvasRef.current) {
      ctxRef.current = canvasRef.current.getContext("2d")
    }
    return () => {
      ctxRef.current = null
    }
  }, [])

  // Cache container bounding rect via ResizeObserver + window resize so mousemove avoids layout thrashing
  useEffect(() => {
    const container = containerRef.current
    if (!container) return undefined

    const updateRect = () => {
      if (containerRef.current) {
        rectRef.current = containerRef.current.getBoundingClientRect()
      }
    }

    updateRect()

    let observer = null
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(updateRect)
      observer.observe(container)
    }
    window.addEventListener("resize", updateRect, { passive: true })

    return () => {
      if (observer) observer.disconnect()
      window.removeEventListener("resize", updateRect)
    }
  }, [])

  const handleMouseMove = useCallback((e) => {
    if (typeof document !== "undefined" && document.hidden) return
    if (!containerRef.current || !canvasRef.current) return

    const rect = rectRef.current || containerRef.current.getBoundingClientRect()
    rectRef.current = rect

    const x = Math.floor((e.clientX - rect.left) / pixelSize)
    const y = Math.floor((e.clientY - rect.top) / pixelSize)

    const key = `${x}-${y}`
    activePixels.current.set(key, performance.now())

    if (!rafRef.current && drawRef.current) {
      rafRef.current = requestAnimationFrame(drawRef.current)
    }
  }, [pixelSize])

  // Sync canvas size with container
  useEffect(() => {
    if (canvasRef.current && dimensions.width && dimensions.height) {
      canvasRef.current.width = dimensions.width
      canvasRef.current.height = dimensions.height
      ctxRef.current = canvasRef.current.getContext("2d")
      if (containerRef.current) {
        rectRef.current = containerRef.current.getBoundingClientRect()
      }
      if (activePixels.current.size > 0 && !rafRef.current && drawRef.current && !document.hidden) {
        rafRef.current = requestAnimationFrame(drawRef.current)
      }
    }
  }, [dimensions])

  // Pause RAF when tab is hidden and resume if active pixels remain
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (rafRef.current) {
          cancelAnimationFrame(rafRef.current)
          rafRef.current = null
        }
      } else if (activePixels.current.size > 0 && !rafRef.current && drawRef.current) {
        rafRef.current = requestAnimationFrame(drawRef.current)
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange)
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange)
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }
  }, [])

  return (
    <div
      ref={containerRef}
      className={cn(
        "absolute inset-0 w-full h-full pointer-events-auto",
        className
      )}
      onMouseMove={handleMouseMove}
    >
      <canvas
        ref={canvasRef}
        className="block w-full h-full"
      />
    </div>
  )
}

PixelTrail.propTypes = {
  pixelSize: PropTypes.number,
  fadeDuration: PropTypes.number,
  delay: PropTypes.number,
  className: PropTypes.string,
  pixelColor: PropTypes.string,
}

export { PixelTrail }

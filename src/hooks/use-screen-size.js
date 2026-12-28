import { useEffect, useMemo, useState } from "react"

const sizeOrder = {
  xs: 0,
  sm: 1,
  md: 2,
  lg: 3,
  xl: 4,
  "2xl": 5,
}

function resolveScreenSize(width) {
  if (width >= 1536) return "2xl"
  if (width >= 1280) return "xl"
  if (width >= 1024) return "lg"
  if (width >= 768) return "md"
  if (width >= 640) return "sm"
  return "xs"
}

function getInitialScreenSize() {
  if (typeof window === "undefined") return "xs"
  return resolveScreenSize(window.innerWidth)
}

/**
 * A class that allows for easy comparison of screen size names (xs, sm, md, lg, xl, 2xl).
 */
class ComparableScreenSize {
  constructor(value) {
    this.value = value
  }

  toString() {
    return this.value
  }

  valueOf() {
    return sizeOrder[this.value]
  }

  equals(other) {
    return this.value === other
  }

  lessThan(other) {
    return this.valueOf() < sizeOrder[other]
  }

  greaterThan(other) {
    return this.valueOf() > sizeOrder[other]
  }

  lessThanOrEqual(other) {
    return this.valueOf() <= sizeOrder[other]
  }

  greaterThanOrEqual(other) {
    return this.valueOf() >= sizeOrder[other]
  }
}

/**
 * Hook that returns the current screen size and provides comparison methods.
 * Initializes synchronously from window.innerWidth and debounces resize events.
 *
 * @returns {ComparableScreenSize} Current screen size object with comparison methods
 */
const useScreenSize = () => {
  const [screenSize, setScreenSize] = useState(getInitialScreenSize)

  useEffect(() => {
    const handleResize = () => {
      setScreenSize(resolveScreenSize(window.innerWidth))
    }

    let timeoutId
    const debouncedHandleResize = () => {
      clearTimeout(timeoutId)
      timeoutId = setTimeout(handleResize, 150)
    }

    window.addEventListener("resize", debouncedHandleResize)
    return () => {
      window.removeEventListener("resize", debouncedHandleResize)
      clearTimeout(timeoutId)
    }
  }, [])

  return useMemo(() => new ComparableScreenSize(screenSize), [screenSize])
}

export { useScreenSize }

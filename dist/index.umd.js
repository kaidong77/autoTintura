(function(global, factory) {
  typeof exports === "object" && typeof module !== "undefined" ? factory(exports) : typeof define === "function" && define.amd ? define(["exports"], factory) : (global = typeof globalThis !== "undefined" ? globalThis : global || self, factory(global.AutoTintura = {}));
})(this, function(exports2) {
  "use strict";var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  function rgbToHex(r, g, b) {
    return "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("");
  }
  function rgbToHsl(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0;
    let s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      switch (max) {
        case r:
          h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
          break;
        case g:
          h = ((b - r) / d + 2) / 6;
          break;
        case b:
          h = ((r - g) / d + 4) / 6;
          break;
      }
    }
    return {
      h: Math.round(h * 360),
      s: Math.round(s * 100),
      l: Math.round(l * 100)
    };
  }
  function getLuminance(r, g, b) {
    const [rs, gs, bs] = [r, g, b].map((c) => {
      c /= 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
  }
  function calculateWCAGContrast(color1, color2) {
    const l1 = getLuminance(color1.r, color1.g, color1.b);
    const l2 = getLuminance(color2.r, color2.g, color2.b);
    const lighter = Math.max(l1, l2);
    const darker = Math.min(l1, l2);
    return (lighter + 0.05) / (darker + 0.05);
  }
  function hslToRgb(h, s, l) {
    h /= 360;
    s /= 100;
    l /= 100;
    let r, g, b;
    if (s === 0) {
      r = g = b = l;
    } else {
      const hue2rgb = (p2, q2, t) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p2 + (q2 - p2) * 6 * t;
        if (t < 1 / 2) return q2;
        if (t < 2 / 3) return p2 + (q2 - p2) * (2 / 3 - t) * 6;
        return p2;
      };
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      r = hue2rgb(p, q, h + 1 / 3);
      g = hue2rgb(p, q, h);
      b = hue2rgb(p, q, h - 1 / 3);
    }
    return {
      r: Math.round(r * 255),
      g: Math.round(g * 255),
      b: Math.round(b * 255)
    };
  }
  function classifyColorTemperature(color) {
    const hsl = rgbToHsl(color.r, color.g, color.b);
    const { h, s } = hsl;
    if (s > 70) {
      return "vibrant";
    }
    if (h >= 0 && h <= 60 || h >= 300 && h <= 360) {
      return "warm";
    }
    if (h >= 180 && h <= 270) {
      return "cool";
    }
    return "neutral";
  }
  function adjustToColorSystem(color, preference) {
    if (!preference.temperature) {
      return color;
    }
    const hsl = rgbToHsl(color.r, color.g, color.b);
    let { h, s, l } = hsl;
    switch (preference.temperature) {
      case "warm":
        if (h > 60 && h < 300) {
          h = h > 180 ? (h + 20) % 360 : (h - 20 + 360) % 360;
        }
        s = Math.min(100, s + 10);
        break;
      case "cool":
        if (h < 180 || h > 270) {
          h = (h + 180) % 360;
          h = h < 180 ? Math.max(180, h) : Math.min(270, h);
        }
        s = Math.min(100, s + 5);
        break;
      case "neutral":
        s = Math.max(0, s - 30);
        break;
      case "vibrant":
        s = Math.min(100, s + 30);
        l = Math.max(40, Math.min(70, l));
        break;
    }
    l = Math.max(15, Math.min(85, l));
    return hslToRgb(h, s, l);
  }
  function getTargetLightness(preference, originalLightness) {
    if (Array.isArray(preference)) {
      const [min, max] = preference;
      if (originalLightness !== void 0) {
        if (originalLightness >= min && originalLightness <= max) {
          return originalLightness;
        }
        return originalLightness < min ? min : max;
      }
      return (min + max) / 2;
    }
    switch (preference) {
      case "dark":
        return 20;
      case "light":
        return 80;
      case "auto":
        if (originalLightness !== void 0) {
          return originalLightness < 50 ? 25 : 75;
        }
        return 50;
      default:
        return 50;
    }
  }
  function adjustBrightness(color, preference) {
    const hsl = rgbToHsl(color.r, color.g, color.b);
    const targetL = getTargetLightness(preference, hsl.l);
    const adjustment = targetL - hsl.l;
    const adjusted = adjustLightness(hsl, adjustment);
    return hslToRgb(adjusted.h, adjusted.s, adjusted.l);
  }
  function calculateHSLDistance(hsl1, hsl2) {
    let dh = Math.abs(hsl1.h - hsl2.h);
    if (dh > 180) dh = 360 - dh;
    return Math.sqrt(
      Math.pow(dh / 360, 2) * 1 + Math.pow((hsl1.s - hsl2.s) / 100, 2) * 0.5 + Math.pow((hsl1.l - hsl2.l) / 100, 2) * 0.8
    );
  }
  function getHarmonyColors(baseColor, harmonyType) {
    const hsl = rgbToHsl(baseColor.r, baseColor.g, baseColor.b);
    const colors = [];
    switch (harmonyType) {
      case "original":
        colors.push(baseColor);
        break;
      case "analogous":
        colors.push(
          hslToRgb((hsl.h - 30 + 360) % 360, hsl.s, hsl.l),
          baseColor,
          hslToRgb((hsl.h + 30) % 360, hsl.s, hsl.l)
        );
        break;
      case "complementary":
        colors.push(
          baseColor,
          hslToRgb((hsl.h + 180) % 360, hsl.s, hsl.l)
        );
        break;
      case "triadic":
        colors.push(
          baseColor,
          hslToRgb((hsl.h + 120) % 360, hsl.s, hsl.l),
          hslToRgb((hsl.h + 240) % 360, hsl.s, hsl.l)
        );
        break;
      case "split-complementary":
        colors.push(
          baseColor,
          hslToRgb((hsl.h + 150) % 360, hsl.s, hsl.l),
          hslToRgb((hsl.h + 210) % 360, hsl.s, hsl.l)
        );
        break;
      case "tetradic":
        colors.push(
          baseColor,
          hslToRgb((hsl.h + 90) % 360, hsl.s, hsl.l),
          hslToRgb((hsl.h + 180) % 360, hsl.s, hsl.l),
          hslToRgb((hsl.h + 270) % 360, hsl.s, hsl.l)
        );
        break;
    }
    return colors;
  }
  function adjustLightness(hsl, adjustment) {
    return {
      h: hsl.h,
      s: hsl.s,
      l: Math.max(0, Math.min(100, hsl.l + adjustment))
    };
  }
  class AutoTintura {
    constructor(options = {}) {
      __publicField(this, "options");
      this.options = {
        sampleSize: options.sampleSize || 100,
        threshold: options.threshold || 10,
        colorFormat: options.colorFormat || "hex"
      };
    }
    async analyze(imageSource) {
      const rgb = await this.extractDominantColor(imageSource);
      const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
      return {
        dominantColor: rgb,
        hsl,
        hex: rgbToHex(rgb.r, rgb.g, rgb.b),
        confidence: 0.85
        // TODO 这里的 confidence 暂时硬编码，后续可根据聚类大小计算
      };
    }
    /**
     * 快捷分析图片并返回推荐的背景色（主色、纯色背景与边缘背景）
     * 内部使用单个 ImageColorExtractor 一次性解码图片，完成全局主色、
     * 边缘加权主题色与四边缘色的分析，避免对同一图片重复加载解码。
     * @param imageSource 图片资源（URL 字符串 / HTMLImageElement / HTMLCanvasElement / ImageData）
     * @param options 分析与生成选项，参考 SmartBackgroundOptions
     * @returns 分析结果：包含全局主色信息、推荐纯色背景、可选的边缘背景（渐变或纯色）
     * @throws 图片加载失败、跨域导致 Canvas 被污染（Tainted Canvas）时抛出错误
     */
    async getSmartBackground(imageSource, options = {}) {
      const {
        includeEdgeBackground = true,
        isGradient = true,
        gradientDirection = "vertical",
        maxProcessingSize = this.options.maxProcessingSize,
        ...restOptions
      } = options;
      const effectiveMaxSize = maxProcessingSize || this.options.maxProcessingSize || 1e3;
      const extractorOptions = {
        maxProcessingSize: effectiveMaxSize,
        // 过滤掉不支持的 'hex' 格式，确保底层提取器只处理它能识别的 rgb/hsl
        colorFormat: this.options.colorFormat === "hex" ? "rgb" : this.options.colorFormat,
        // 图片尺寸的 10% 作为边缘宽度（最小 50 像素）
        edgeWidth: Math.max(50, Math.floor(effectiveMaxSize * 0.1)),
        weightFunction: "gaussian",
        gaussianSigma: 40
        // 控制高斯衰减速度，值越大衰减越慢
      };
      const extractor = new ImageColorExtractor(extractorOptions);
      const { dominantColor, weightedThemeColor, edgeColors } = await extractor.analyzeImage(imageSource);
      const dominantHsl = rgbToHsl(dominantColor.r, dominantColor.g, dominantColor.b);
      const dominantColorResult = {
        dominantColor,
        hsl: dominantHsl,
        hex: rgbToHex(dominantColor.r, dominantColor.g, dominantColor.b),
        confidence: 0.85
        // TODO 这里的 confidence 暂时硬编码，后续可根据聚类大小计算
      };
      const solidBackground = this.generateSolidBackground(
        weightedThemeColor,
        restOptions
      );
      const result = {
        dominantColor: dominantColorResult,
        solidBackground
      };
      if (includeEdgeBackground) {
        if (isGradient) {
          result.edgeBackground = this.generateGradient(
            edgeColors,
            gradientDirection,
            restOptions.colorSystemPreference
          );
        } else {
          const avgR = Math.round((edgeColors.top.r + edgeColors.bottom.r + edgeColors.left.r + edgeColors.right.r) / 4);
          const avgG = Math.round((edgeColors.top.g + edgeColors.bottom.g + edgeColors.left.g + edgeColors.right.g) / 4);
          const avgB = Math.round((edgeColors.top.b + edgeColors.bottom.b + edgeColors.left.b + edgeColors.right.b) / 4);
          result.edgeBackground = {
            type: "solid",
            color: { r: avgR, g: avgG, b: avgB },
            // 补齐 SolidColorResult 结构要求的字段（对比度按边缘平均色与全局主色计算）
            contrastWithImage: Math.round(calculateWCAGContrast(dominantColor, { r: avgR, g: avgG, b: avgB }) * 100) / 100,
            harmonyType: "original",
            cssValue: `rgb(${avgR}, ${avgG}, ${avgB})`
          };
        }
      }
      return result;
    }
    setOptions(options) {
      this.options = { ...this.options, ...options };
    }
    getOptions() {
      return { ...this.options };
    }
    async extractDominantColor(imageSource) {
      const extractorOptions = {
        maxProcessingSize: this.options.maxProcessingSize,
        // 过滤掉不支持的 'hex' 格式，确保底层提取器只处理它能识别的 rgb/hsl
        colorFormat: this.options.colorFormat === "hex" ? "rgb" : this.options.colorFormat
      };
      const extractor = new ImageColorExtractor(extractorOptions);
      return extractor.extractDominantColor(imageSource);
    }
    generateSolidBackground(dominantColor, options = {}) {
      const {
        harmonyType = "original",
        // 默认改回 original，保持与边缘一致
        selectionStrategy = "seamless",
        // 默认使用无缝模式，追求最接近原色
        minContrast = 3,
        maxContrast = 10,
        lightnessAdjustment = -15,
        brightnessPreference,
        colorSystemPreference
      } = options;
      const dominantHsl = rgbToHsl(dominantColor.r, dominantColor.g, dominantColor.b);
      const harmonyColors = getHarmonyColors(dominantColor, harmonyType);
      let bestBackground = dominantColor;
      let bestContrast = 0;
      let minDistance = Infinity;
      for (const hColor of harmonyColors) {
        const baseHsl = rgbToHsl(hColor.r, hColor.g, hColor.b);
        for (let adjust = lightnessAdjustment; adjust <= -lightnessAdjustment; adjust += 5) {
          const adjustedHsl = adjustLightness(baseHsl, adjust);
          const bgColor = hslToRgb(adjustedHsl.h, adjustedHsl.s, adjustedHsl.l);
          const contrast = calculateWCAGContrast(dominantColor, bgColor);
          if (contrast >= minContrast && contrast <= maxContrast) {
            if (selectionStrategy === "contrast") {
              if (contrast > bestContrast) {
                bestContrast = contrast;
                bestBackground = bgColor;
              }
            } else {
              const distance = calculateHSLDistance(dominantHsl, adjustedHsl);
              if (distance < minDistance) {
                minDistance = distance;
                bestBackground = bgColor;
                bestContrast = contrast;
              }
            }
          }
        }
      }
      if (bestContrast === 0 || selectionStrategy === "seamless" && minDistance === Infinity) {
        let fallbackL;
        let fallbackS = dominantHsl.s;
        if (dominantHsl.s < 20) {
          if (dominantHsl.l < 30) {
            fallbackL = 50;
            fallbackS = 5;
          } else if (dominantHsl.l > 70) {
            fallbackL = 40;
            fallbackS = 5;
          } else {
            fallbackL = dominantHsl.l > 50 ? 20 : 80;
          }
        } else {
          fallbackL = dominantHsl.l > 50 ? 10 : 90;
        }
        bestBackground = hslToRgb(dominantHsl.h, fallbackS, fallbackL);
        bestContrast = calculateWCAGContrast(dominantColor, bestBackground);
      }
      if (brightnessPreference) {
        bestBackground = adjustBrightness(bestBackground, brightnessPreference);
        bestContrast = calculateWCAGContrast(dominantColor, bestBackground);
      }
      if (colorSystemPreference) {
        bestBackground = adjustToColorSystem(bestBackground, colorSystemPreference);
        bestContrast = calculateWCAGContrast(dominantColor, bestBackground);
      }
      return {
        type: "solid",
        color: bestBackground,
        contrastWithImage: Math.round(bestContrast * 100) / 100,
        harmonyType,
        selectionStrategy,
        cssValue: `rgb(${bestBackground.r}, ${bestBackground.g}, ${bestBackground.b})`
      };
    }
    generateGradient(edgeColors, direction = "vertical", colorSystemPreference) {
      let colors = [];
      let adjustedTop = edgeColors.top;
      let adjustedBottom = edgeColors.bottom;
      let adjustedLeft = edgeColors.left;
      let adjustedRight = edgeColors.right;
      if (colorSystemPreference) {
        if (!colorSystemPreference.preserveOriginal) {
          adjustedTop = adjustToColorSystem(edgeColors.top, colorSystemPreference);
          adjustedBottom = adjustToColorSystem(edgeColors.bottom, colorSystemPreference);
          adjustedLeft = adjustToColorSystem(edgeColors.left, colorSystemPreference);
          adjustedRight = adjustToColorSystem(edgeColors.right, colorSystemPreference);
        }
      }
      switch (direction) {
        case "vertical":
          colors = [
            { offset: 0, color: adjustedTop },
            { offset: 1, color: adjustedBottom }
          ];
          break;
        case "horizontal":
          colors = [
            { offset: 0, color: adjustedLeft },
            { offset: 1, color: adjustedRight }
          ];
          break;
        case "corners":
          colors = [
            { offset: 0, color: adjustedTop },
            { offset: 0.33, color: adjustedRight },
            { offset: 0.66, color: adjustedBottom },
            { offset: 1, color: adjustedLeft }
          ];
          break;
        default:
          colors = [
            { offset: 0, color: adjustedTop },
            { offset: 1, color: adjustedBottom }
          ];
      }
      let cssDirection;
      let cssValue;
      switch (direction) {
        case "vertical":
          cssDirection = "to bottom";
          cssValue = `linear-gradient(${cssDirection}, rgb(${colors[0].color.r},${colors[0].color.g},${colors[0].color.b}), rgb(${colors[1].color.r},${colors[1].color.g},${colors[1].color.b}))`;
          break;
        case "horizontal":
          cssDirection = "to right";
          cssValue = `linear-gradient(${cssDirection}, rgb(${colors[0].color.r},${colors[0].color.g},${colors[0].color.b}), rgb(${colors[1].color.r},${colors[1].color.g},${colors[1].color.b}))`;
          break;
        case "corners":
          cssDirection = "to bottom right";
          cssValue = `linear-gradient(${cssDirection}, rgb(${colors[0].color.r},${colors[0].color.g},${colors[0].color.b}) 0%, rgb(${colors[1].color.r},${colors[1].color.g},${colors[1].color.b}) 33%, rgb(${colors[2].color.r},${colors[2].color.g},${colors[2].color.b}) 66%, rgb(${colors[3].color.r},${colors[3].color.g},${colors[3].color.b}) 100%)`;
          break;
        default:
          cssDirection = "to bottom";
          cssValue = `linear-gradient(${cssDirection}, rgb(${colors[0].color.r},${colors[0].color.g},${colors[0].color.b}), rgb(${colors[1].color.r},${colors[1].color.g},${colors[1].color.b}))`;
      }
      return {
        type: "gradient",
        direction,
        colors,
        cssValue
      };
    }
    static checkBrowserSupport() {
      const compatibility = {
        canvasSupported: false,
        canvas2DSupported: false,
        imageDataSupported: false,
        crossOriginSupported: false,
        webpSupported: null,
        taintedCanvasSupported: false,
        browserName: "unknown",
        browserVersion: null,
        os: "unknown",
        isMobile: false,
        issues: []
      };
      const errors = [];
      const warnings = [];
      if (typeof window === "undefined" || typeof document === "undefined") {
        errors.push("Browser environment not detected");
        return { supported: false, compatibility, errors, warnings };
      }
      const ua = navigator.userAgent;
      compatibility.isMobile = /mobile|android|iphone|ipad|tablet/i.test(ua);
      if (/edge/i.test(ua)) {
        compatibility.browserName = "Edge";
        const match = ua.match(/edge\/(\d+)/i);
        compatibility.browserVersion = match ? match[1] : null;
      } else if (/chrome/i.test(ua)) {
        compatibility.browserName = "Chrome";
        const match = ua.match(/chrome\/(\d+)/i);
        compatibility.browserVersion = match ? match[1] : null;
      } else if (/firefox/i.test(ua)) {
        compatibility.browserName = "Firefox";
        const match = ua.match(/firefox\/(\d+)/i);
        compatibility.browserVersion = match ? match[1] : null;
      } else if (/safari/i.test(ua) && !/chrome/i.test(ua)) {
        compatibility.browserName = "Safari";
        const match = ua.match(/version\/(\d+)/i);
        compatibility.browserVersion = match ? match[1] : null;
      } else if (/msie|trident/i.test(ua)) {
        compatibility.browserName = "IE";
        const match = ua.match(/(?:msie |rv:)(\d+)/i);
        compatibility.browserVersion = match ? match[1] : null;
      }
      if (/windows/i.test(ua)) {
        compatibility.os = "Windows";
      } else if (/mac/i.test(ua)) {
        compatibility.os = "macOS";
      } else if (/linux/i.test(ua)) {
        compatibility.os = "Linux";
      } else if (/android/i.test(ua)) {
        compatibility.os = "Android";
      } else if (/ios|iphone|ipad/i.test(ua)) {
        compatibility.os = "iOS";
      }
      try {
        const testCanvas = document.createElement("canvas");
        compatibility.canvasSupported = !!testCanvas;
      } catch (e) {
        compatibility.issues.push("Canvas creation failed");
      }
      try {
        const testCanvas = document.createElement("canvas");
        const testCtx = testCanvas.getContext("2d");
        compatibility.canvas2DSupported = !!testCtx;
        if (testCtx) {
          const testImageData = testCtx.createImageData(1, 1);
          compatibility.imageDataSupported = !!testImageData;
        }
      } catch (e) {
        compatibility.issues.push("Canvas 2D context not available");
      }
      try {
        const img = new Image();
        compatibility.crossOriginSupported = img.crossOrigin !== void 0;
      } catch (e) {
        compatibility.issues.push("Cross-origin attribute not supported");
      }
      try {
        const testCanvas = document.createElement("canvas");
        testCanvas.width = 1;
        testCanvas.height = 1;
        const testCtx = testCanvas.getContext("2d");
        if (testCtx) {
          testCtx.fillStyle = "red";
          testCtx.fillRect(0, 0, 1, 1);
          const dataUrl = testCanvas.toDataURL("image/webp");
          compatibility.webpSupported = dataUrl.startsWith("data:image/webp");
        }
      } catch (e) {
        compatibility.webpSupported = false;
      }
      try {
        const testCanvas = document.createElement("canvas");
        testCanvas.width = 1;
        testCanvas.height = 1;
        const testCtx = testCanvas.getContext("2d");
        if (testCtx) {
          const testImageData = new ImageData(new Uint8ClampedArray([255, 255, 255, 255]), 1, 1);
          testCtx.putImageData(testImageData, 0, 0);
          const readBack = testCtx.getImageData(0, 0, 1, 1);
          compatibility.taintedCanvasSupported = readBack.data[0] === 255;
        }
      } catch (e) {
        compatibility.taintedCanvasSupported = false;
      }
      if (!compatibility.canvasSupported) {
        errors.push("Canvas API is not supported in this browser");
      }
      if (!compatibility.canvas2DSupported) {
        errors.push("Canvas 2D Context is not available");
      }
      if (!compatibility.imageDataSupported) {
        warnings.push("ImageData API may not be fully supported");
      }
      if (compatibility.webpSupported === false) {
        warnings.push("WebP format is not supported, using PNG/JPEG fallback");
      }
      const supported = compatibility.canvasSupported && compatibility.canvas2DSupported;
      return { supported, compatibility, errors, warnings };
    }
  }
  __publicField(AutoTintura, "rgbToHex", rgbToHex);
  __publicField(AutoTintura, "rgbToHsl", rgbToHsl);
  __publicField(AutoTintura, "classifyColorTemperature", classifyColorTemperature);
  __publicField(AutoTintura, "adjustToColorSystem", adjustToColorSystem);
  const MAX_PIXELS = 2e6;
  class ImageColorExtractor {
    /**
     * 构造图像颜色提取器
     * 注意：构造时不会立即创建 canvas，而是在首次使用时通过 ensureCanvas 延迟创建，
     * 从而避免在 SSR/Node 等无 DOM 环境下构造即报错。
     * @param options 提取器配置，参考 ImageColorExtractorOptions
     */
    constructor(options = {}) {
      __publicField(this, "options");
      __publicField(this, "canvas", null);
      __publicField(this, "ctx", null);
      __publicField(this, "imageWidth", 0);
      __publicField(this, "imageHeight", 0);
      this.options = {
        edgeWidth: options.edgeWidth || 10,
        colorFormat: options.colorFormat || "rgb",
        minClusterSize: options.minClusterSize || 5,
        kMeansIterations: options.kMeansIterations || 10,
        maxProcessingSize: options.maxProcessingSize || 1e3,
        // 像素总量上限，默认 2000000（防止极端大图导致内存溢出）
        maxPixels: options.maxPixels || MAX_PIXELS,
        weightFunction: options.weightFunction || "linear",
        gaussianSigma: options.gaussianSigma || 30,
        clearCanvasAfterUse: options.clearCanvasAfterUse !== false
      };
    }
    /**
     * 确保内部 canvas 与 2D 上下文已创建（延迟初始化）
     * 所有使用 this.ctx / this.canvas 的方法在访问前都应调用本方法。
     * @throws 当运行环境无 DOM（document 未定义，如 SSR/Node）时抛出友好错误
     */
    ensureCanvas() {
      if (typeof document === "undefined") {
        throw new Error("AutoTintura/ImageColorExtractor 仅支持浏览器环境，当前检测不到 DOM（document 未定义），可能运行在 SSR/Node 环境");
      }
      if (!this.canvas) {
        this.canvas = document.createElement("canvas");
      }
      if (!this.ctx) {
        this.ctx = this.canvas.getContext("2d", { willReadFrequently: true });
      }
    }
    /**
     * 将图片资源统一解析为可绘制的 HTMLImageElement 或 ImageData
     * 增加了跨环境（SSR/Node）兜底判断：当全局构造器（HTMLImageElement 等）不可用时，
     * 通过 tagName / 属性存在性等方式识别资源类型。
     * @param source 图片资源（URL 字符串 / HTMLImageElement / HTMLCanvasElement / ImageData）
     * @returns 可绘制到 canvas 的图片对象或 ImageData 像素数据
     * @throws 不支持的资源类型或无法获取 canvas 上下文时抛出错误
     */
    async loadImage(source) {
      if (typeof HTMLImageElement !== "undefined" && source instanceof HTMLImageElement || (source == null ? void 0 : source.tagName) === "IMG" && "naturalWidth" in source) {
        const img = source;
        if (img.complete && img.naturalWidth > 0) {
          return img;
        }
        return this.loadImageFromURL(img.src);
      }
      if (typeof HTMLCanvasElement !== "undefined" && source instanceof HTMLCanvasElement || (source == null ? void 0 : source.tagName) === "CANVAS" && typeof source.getContext === "function") {
        const canvasEl = source;
        const ctx = canvasEl.getContext("2d");
        if (ctx) {
          return ctx.getImageData(0, 0, canvasEl.width, canvasEl.height);
        }
        throw new Error("Cannot get context from canvas");
      }
      if (typeof ImageData !== "undefined" && source instanceof ImageData || typeof source === "object" && source !== null && "data" in source && "width" in source && "height" in source) {
        return source;
      }
      if (typeof source === "string") {
        return this.loadImageFromURL(source);
      }
      throw new Error("Unsupported image source type");
    }
    async loadImageFromURL(url) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => resolve(img);
        img.onerror = (e) => {
          const isCrossOrigin = url.startsWith("http://") || url.startsWith("https://");
          if (isCrossOrigin) {
            const errorMsg = `Failed to load cross-origin image from URL: ${url}. Ensure the image server allows cross-origin requests (CORS).`;
            reject(new Error(errorMsg));
          } else {
            reject(new Error(`Failed to load image from URL: ${url}`));
          }
        };
        img.src = url;
      });
    }
    /**
     * 计算图片缩放比例
     * 规则：scale = min(1, maxProcessingSize/长边, sqrt(MAX_PIXELS/(宽*高)))，
     * 保证缩放后长边不超过 maxProcessingSize 且总像素数不超过 MAX_PIXELS。
     * @param srcWidth 源图片宽度
     * @param srcHeight 源图片高度
     * @returns 缩放比例 (0-1)，小于 1 表示需要缩小，等于 1 表示无需缩放
     */
    calculateScale(srcWidth, srcHeight) {
      const { maxProcessingSize, maxPixels } = this.options;
      const scaleBySize = maxProcessingSize / Math.max(srcWidth, srcHeight);
      const scaleByPixels = srcWidth * srcHeight > 0 ? Math.sqrt(maxPixels / (srcWidth * srcHeight)) : 1;
      return Math.min(1, scaleBySize, scaleByPixels);
    }
    /**
     * 将图片绘制到内部 canvas 上（绘制前按需缩放）
     * 当源图片长边超过 maxProcessingSize 或总像素超过 MAX_PIXELS 时，
     * 会等比例缩放后再绘制，同时更新 this.imageWidth / this.imageHeight 为缩放后尺寸。
     * @param source 待绘制的图片元素或像素数据
     * @throws canvas 2D 上下文不可用、运行环境无 DOM 时抛出错误
     */
    drawImageToCanvas(source) {
      this.ensureCanvas();
      if (!this.ctx || !this.canvas) {
        throw new Error("Canvas 2D context not available");
      }
      if (source instanceof HTMLImageElement) {
        const scale = this.calculateScale(source.naturalWidth, source.naturalHeight);
        const drawWidth = Math.max(1, Math.round(source.naturalWidth * scale));
        const drawHeight = Math.max(1, Math.round(source.naturalHeight * scale));
        this.imageWidth = drawWidth;
        this.imageHeight = drawHeight;
        this.canvas.width = drawWidth;
        this.canvas.height = drawHeight;
        this.ctx.drawImage(source, 0, 0, drawWidth, drawHeight);
      } else {
        const scale = this.calculateScale(source.width, source.height);
        const drawWidth = Math.max(1, Math.round(source.width * scale));
        const drawHeight = Math.max(1, Math.round(source.height * scale));
        this.imageWidth = drawWidth;
        this.imageHeight = drawHeight;
        this.canvas.width = drawWidth;
        this.canvas.height = drawHeight;
        if (source.width === drawWidth && source.height === drawHeight) {
          this.ctx.putImageData(source, 0, 0);
        } else {
          const tempCanvas = document.createElement("canvas");
          tempCanvas.width = source.width;
          tempCanvas.height = source.height;
          const tempCtx = tempCanvas.getContext("2d");
          if (!tempCtx) {
            throw new Error("Canvas 2D context not available");
          }
          tempCtx.putImageData(source, 0, 0);
          this.ctx.drawImage(tempCanvas, 0, 0, drawWidth, drawHeight);
        }
      }
    }
    /**
     * 清理内部 canvas，释放内存（仅在 clearCanvasAfterUse 开启时执行）
     * @throws 运行环境无 DOM 时抛出友好错误
     */
    clearCanvas() {
      this.ensureCanvas();
      if (!this.ctx || !this.canvas) {
        return;
      }
      if (this.options.clearCanvasAfterUse) {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.canvas.width = 0;
        this.canvas.height = 0;
      }
    }
    /**
     * 计算采样点权重
     * @param distance 距离边缘的距离
     * @returns 权重值 (0-1)
     */
    calculateWeight(distance) {
      const { weightFunction, edgeWidth, gaussianSigma } = this.options;
      if (weightFunction === "gaussian") {
        return Math.exp(-(distance * distance) / (2 * gaussianSigma * gaussianSigma));
      }
      return Math.max(0, 1 - distance / edgeWidth);
    }
    /**
     * 从 ImageData 中采样指定边缘区域的像素（应用距离加权）
     * 与 sampleEdgePixels 共用同一套距离加权逻辑，供整图切片与 canvas 区域读取两种场景复用。
     * @param imageData 像素数据源（可为整图，也可为某区域的切片数据）
     * @param sx 采样区域左上角 x 坐标（相对 imageData 原点）
     * @param sy 采样区域左上角 y 坐标（相对 imageData 原点）
     * @param sw 采样区域宽度
     * @param sh 采样区域高度
     * @param edge 边缘类型，决定距离的计算方向（top 自上而下 / bottom 自下而上等）
     * @returns 加权后的像素列表
     */
    sampleEdgeRegion(imageData, sx, sy, sw, sh, edge) {
      const data = imageData.data;
      const fullWidth = imageData.width;
      const pixels = [];
      for (let y = 0; y < sh; y++) {
        for (let x = 0; x < sw; x++) {
          const idx = ((sy + y) * fullWidth + (sx + x)) * 4;
          const a = data[idx + 3];
          if (a < 128) continue;
          let distance = 0;
          switch (edge) {
            case "top":
              distance = y;
              break;
            case "bottom":
              distance = sh - 1 - y;
              break;
            case "left":
              distance = x;
              break;
            case "right":
              distance = sw - 1 - x;
              break;
          }
          const weight = this.calculateWeight(distance);
          pixels.push({
            r: data[idx],
            g: data[idx + 1],
            b: data[idx + 2],
            weight
          });
        }
      }
      return pixels;
    }
    /**
     * 采样边缘像素，仅读取必要区域并应用加权采样
     * @param edge 边缘类型（top / bottom / left / right）
     * @returns 加权后的像素列表
     * @throws canvas 2D 上下文不可用、运行环境无 DOM 时抛出错误
     */
    sampleEdgePixels(edge) {
      this.ensureCanvas();
      if (!this.ctx) {
        throw new Error("Canvas context not available");
      }
      const { edgeWidth } = this.options;
      let sx = 0, sy = 0, sw = this.imageWidth, sh = this.imageHeight;
      switch (edge) {
        case "top":
          sh = Math.min(edgeWidth, this.imageHeight);
          break;
        case "bottom":
          sy = Math.max(0, this.imageHeight - edgeWidth);
          sh = this.imageHeight - sy;
          break;
        case "left":
          sw = Math.min(edgeWidth, this.imageWidth);
          break;
        case "right":
          sx = Math.max(0, this.imageWidth - edgeWidth);
          sw = this.imageWidth - sx;
          break;
      }
      try {
        const imageData = this.ctx.getImageData(sx, sy, sw, sh);
        return this.sampleEdgeRegion(imageData, 0, 0, sw, sh, edge);
      } catch (e) {
        console.warn("***sampleEdgePixels 获取像素数据失败，可能是跨域导致", e);
        return [];
      }
    }
    kMeansClustering(pixels, k = 3) {
      if (pixels.length === 0) {
        return [];
      }
      const centroids = this.initializeCentroids(pixels, k);
      let clusters = [];
      for (let iteration = 0; iteration < this.options.kMeansIterations; iteration++) {
        clusters = centroids.map((c) => ({ pixels: [], centroid: { ...c }, size: 0 }));
        for (const pixel of pixels) {
          let minDist = Infinity;
          let closestIdx = 0;
          for (let i = 0; i < centroids.length; i++) {
            const dist = this.colorDistance(pixel, centroids[i]);
            if (dist < minDist) {
              minDist = dist;
              closestIdx = i;
            }
          }
          clusters[closestIdx].pixels.push(pixel);
        }
        for (let i = 0; i < clusters.length; i++) {
          if (clusters[i].pixels.length > 0) {
            clusters[i].centroid = this.calculateCentroid(clusters[i].pixels);
            clusters[i].size = clusters[i].pixels.length;
          }
        }
        centroids.splice(0, centroids.length, ...clusters.map((c) => c.centroid));
      }
      return clusters.filter((c) => c.size >= this.options.minClusterSize).sort((a, b) => b.size - a.size);
    }
    /**
     * 初始化聚类中心（使用 K-Means++ 思想）
     * @param pixels 像素列表
     * @param k 聚类数量
     * @returns 初始质心列表
     */
    initializeCentroids(pixels, k) {
      if (pixels.length === 0) return [];
      const centroids = [{ ...pixels[Math.floor(Math.random() * pixels.length)] }];
      for (let i = 1; i < k; i++) {
        let maxDist = -1;
        let nextCentroidIdx = 0;
        for (let j = 0; j < pixels.length; j += Math.max(1, Math.floor(pixels.length / 200))) {
          let minDistToAnyCentroid = Infinity;
          for (const c of centroids) {
            const dist = this.colorDistance(pixels[j], c);
            if (dist < minDistToAnyCentroid) {
              minDistToAnyCentroid = dist;
            }
          }
          if (minDistToAnyCentroid > maxDist) {
            maxDist = minDistToAnyCentroid;
            nextCentroidIdx = j;
          }
        }
        centroids.push({ ...pixels[nextCentroidIdx] });
      }
      return centroids;
    }
    /**
     * 计算两个颜色的平方欧氏距离（RGB 空间）
     * 使用 x*x 代替 Math.pow(x, 2)，避免函数调用开销，性能更优。
     * @param c1 第一个颜色
     * @param c2 第二个颜色
     * @returns 平方距离值（比较大小时无需开方）
     */
    colorDistance(c1, c2) {
      const dr = c1.r - c2.r;
      const dg = c1.g - c2.g;
      const db = c1.b - c2.b;
      return dr * dr + dg * dg + db * db;
    }
    /**
     * 计算聚类质心，支持权重累加
     * @param pixels 属于该簇的像素列表
     * @returns 新的质心
     */
    calculateCentroid(pixels) {
      let sumR = 0, sumG = 0, sumB = 0, totalWeight = 0;
      for (const p of pixels) {
        const w = p.weight !== void 0 ? p.weight : 1;
        sumR += p.r * w;
        sumG += p.g * w;
        sumB += p.b * w;
        totalWeight += w;
      }
      if (totalWeight === 0) return { r: 0, g: 0, b: 0 };
      return {
        r: Math.round(sumR / totalWeight),
        g: Math.round(sumG / totalWeight),
        b: Math.round(sumB / totalWeight)
      };
    }
    getDominantColorFromClusters(clusters) {
      if (clusters.length === 0) {
        return { r: 0, g: 0, b: 0 };
      }
      const dominant = clusters[0];
      return dominant.centroid;
    }
    /**
     * 提取边缘加权后的主题色
     * 该颜色比全局主色更倾向于边缘，适合作为背景色的生成基准
     * @param imageSource 图片资源
     * @returns 边缘加权主题色 RGB 值
     * @throws 图片加载失败、跨域污染 canvas 时抛出错误
     */
    async extractThemeColorWithEdgeWeight(imageSource) {
      const imageData = await this.decodeToImageData(imageSource);
      try {
        const pixels = this.samplePixels(imageData, true);
        const clusters = this.kMeansClustering(pixels, 5);
        return this.getDominantColorFromClusters(clusters);
      } finally {
        this.clearCanvas();
      }
    }
    /**
     * 提取图片四边缘的主色（top / bottom / left / right）
     * 内部单次解码图片后，按四个边缘区域采样（保留原 sampleEdgePixels 的
     * canvas 区域读取与加权逻辑），每个区域使用 3 个聚类中心取最大簇质心。
     * @param imageSource 图片资源
     * @returns 四个边缘的主色 RGB 值
     * @throws 图片加载失败、跨域污染 canvas 时抛出错误
     */
    async extractEdgeColors(imageSource) {
      await this.decodeToImageData(imageSource);
      const edges = ["top", "bottom", "left", "right"];
      const edgeColors = {
        top: { r: 0, g: 0, b: 0 },
        bottom: { r: 0, g: 0, b: 0 },
        left: { r: 0, g: 0, b: 0 },
        right: { r: 0, g: 0, b: 0 }
      };
      try {
        for (const edge of edges) {
          const pixels = this.sampleEdgePixels(edge);
          const clusters = this.kMeansClustering(pixels, 3);
          edgeColors[edge] = this.getDominantColorFromClusters(clusters);
        }
      } finally {
        this.clearCanvas();
      }
      return edgeColors;
    }
    /**
     * 提取图片全局主色（K-Means 聚类最大簇质心）
     * @param imageSource 图片资源
     * @returns 全局主色 RGB 值
     * @throws 图片加载失败、跨域污染 canvas 时抛出错误
     */
    async extractDominantColor(imageSource) {
      const imageData = await this.decodeToImageData(imageSource);
      try {
        const weighted = !!this.options.weightFunction;
        const pixels = this.samplePixels(imageData, weighted);
        const clusters = this.kMeansClustering(pixels, 5);
        return this.getDominantColorFromClusters(clusters);
      } finally {
        this.clearCanvas();
      }
    }
    /**
     * 统一的全图像素采样方法（合并原 sampleAllPixels 与 sampleWeightedAllPixels）
     * 遍历像素时过滤透明像素与极端黑白色；weighted 为 true 时计算到最近边缘的
     * 距离并应用权重函数保存 weight，否则不保存 weight。
     * @param imageData 整图像素数据（使用其自身 width/height，缩放后应与实例记录一致）
     * @param weighted 是否进行边缘距离加权采样
     * @returns 采样后的像素列表
     */
    samplePixels(imageData, weighted) {
      const { width, height } = imageData;
      const data = imageData.data;
      const pixels = [];
      const step = Math.max(1, Math.floor(width * height / 1e4));
      for (let y = 0; y < height; y += step) {
        for (let x = 0; x < width; x += step) {
          const idx = (y * width + x) * 4;
          const a = data[idx + 3];
          if (a < 128) continue;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          if (r < 10 && g < 10 && b < 10) continue;
          if (r > 245 && g > 245 && b > 245) continue;
          if (weighted) {
            const distToEdge = Math.min(x, y, width - 1 - x, height - 1 - y);
            const weight = this.calculateWeight(distToEdge);
            pixels.push({ r, g, b, weight });
          } else {
            pixels.push({ r, g, b });
          }
        }
      }
      return pixels;
    }
    /**
     * 解码图片为 ImageData 像素数据（单次加载与绘制）
     * 内部流程：loadImage → drawImageToCanvas（含缩放与像素上限保护）→ getImageData，
     * 并同步更新 this.imageWidth / this.imageHeight（drawImageToCanvas 已更新）。
     * @param source 图片资源
     * @returns 整图的像素数据
     * @throws 运行环境无 DOM、图片加载失败、跨域污染 canvas（Tainted Canvas）时抛出友好错误
     */
    async decodeToImageData(source) {
      const img = await this.loadImage(source);
      this.drawImageToCanvas(img);
      this.ensureCanvas();
      if (!this.ctx) {
        throw new Error("Canvas 2D context not available");
      }
      try {
        const imageData = this.ctx.getImageData(0, 0, this.imageWidth, this.imageHeight);
        return imageData;
      } catch (e) {
        console.error("***decodeToImageData 获取像素数据失败，可能是跨域导致 Canvas 被污染");
        throw new Error("无法读取图片像素数据，可能是图片跨域导致 Canvas 被污染（Tainted Canvas）。请确保图片服务器支持 CORS 或使用同源图片。");
      }
    }
    /**
     * 获取图片像素数据用于外部分析
     * 内部单次解码图片后基于统一采样逻辑直接采样，不重复走 drawImageToCanvas。
     * @param source 图片资源
     * @param mode 采样模式：'full' 表示全局非加权采样，'edge-weighted' 表示边缘距离加权采样
     * @returns 采样后的像素列表（加权模式带 weight 属性）
     * @throws 图片加载失败、跨域污染 canvas 时抛出错误
     */
    async getPixelsForAnalysis(source, mode) {
      const imageData = await this.decodeToImageData(source);
      try {
        return this.samplePixels(imageData, mode === "edge-weighted");
      } finally {
        this.clearCanvas();
      }
    }
    /**
     * 单次解码并完成全部颜色分析（全局主色 / 边缘加权主题色 / 四边缘色）
     * 基于同一份像素数据分别计算，避免对同一图片重复加载解码。
     * @param imageSource 图片资源
     * @returns 分析结果：全局主色、边缘加权主题色与四边缘色
     * @throws 图片加载失败、跨域污染 canvas 时抛出错误
     */
    async analyzeImage(imageSource) {
      const imageData = await this.decodeToImageData(imageSource);
      try {
        const fullPixels = this.samplePixels(imageData, false);
        const fullClusters = this.kMeansClustering(fullPixels, 5);
        const dominantColor = this.getDominantColorFromClusters(fullClusters);
        const weightedPixels = this.samplePixels(imageData, true);
        const weightedClusters = this.kMeansClustering(weightedPixels, 5);
        const weightedThemeColor = this.getDominantColorFromClusters(weightedClusters);
        const { edgeWidth } = this.options;
        const width = imageData.width;
        const height = imageData.height;
        const edgeColors = {
          top: this.getDominantColorFromClusters(this.kMeansClustering(
            this.sampleEdgeRegion(imageData, 0, 0, width, Math.min(edgeWidth, height), "top"),
            3
          )),
          bottom: this.getDominantColorFromClusters(this.kMeansClustering(
            this.sampleEdgeRegion(imageData, 0, Math.max(0, height - edgeWidth), width, height - Math.max(0, height - edgeWidth), "bottom"),
            3
          )),
          left: this.getDominantColorFromClusters(this.kMeansClustering(
            this.sampleEdgeRegion(imageData, 0, 0, Math.min(edgeWidth, width), height, "left"),
            3
          )),
          right: this.getDominantColorFromClusters(this.kMeansClustering(
            this.sampleEdgeRegion(imageData, Math.max(0, width - edgeWidth), 0, width - Math.max(0, width - edgeWidth), height, "right"),
            3
          ))
        };
        return { dominantColor, weightedThemeColor, edgeColors };
      } finally {
        this.clearCanvas();
      }
    }
  }
  __publicField(ImageColorExtractor, "rgbToHsl", rgbToHsl);
  exports2.AutoTintura = AutoTintura;
  exports2.ImageColorExtractor = ImageColorExtractor;
  exports2.default = AutoTintura;
  Object.defineProperties(exports2, { __esModule: { value: true }, [Symbol.toStringTag]: { value: "Module" } });
});
//# sourceMappingURL=index.umd.js.map

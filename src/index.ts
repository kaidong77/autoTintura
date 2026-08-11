/*
 * @Author: fukaidong fukaidong@aspirecn.com
 * @Date: 2026-05-08 12:30:25
 * @LastEditors: fukaidong qiji777@yeah.net
 * @LastEditTime: 2026-08-11
 * @FilePath: \autoTintura\src\index.ts
 * @Description: -
 */
import type {
  RGB,
  HSL,
  BackgroundColorResult,
  TinturaOptions,
  AutoTinturaInstance,
  ImageSource,
  EdgeColors,
  ImageColorExtractorOptions,
  HarmonyType,
  SolidColorResult,
  GenerateSolidBackgroundOptions,
  GradientColorStop,
  GradientDirection,
  GradientResult,
  BrowserCompatibility,
  BrowserSupportResult,
  BrightnessPreference,
  ColorTemperature,
  ColorSystemPreference,
  SmartBackgroundOptions,
  SmartBackgroundResult,
} from './types';

function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

function rgbToHsl(r: number, g: number, b: number): HSL {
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
    l: Math.round(l * 100),
  };
}

function getLuminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r, g, b].map(c => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function calculateWCAGContrast(color1: RGB, color2: RGB): number {
  const l1 = getLuminance(color1.r, color1.g, color1.b);
  const l2 = getLuminance(color2.r, color2.g, color2.b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function hslToRgb(h: number, s: number, l: number): RGB {
  h /= 360;
  s /= 100;
  l /= 100;

  let r: number, g: number, b: number;

  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p: number, q: number, t: number) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1/6) return p + (q - p) * 6 * t;
      if (t < 1/2) return q;
      if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
      return p;
    };

    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1/3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1/3);
  }

  return {
    r: Math.round(r * 255),
    g: Math.round(g * 255),
    b: Math.round(b * 255),
  };
}

function classifyColorTemperature(color: RGB): ColorTemperature {
  const hsl = rgbToHsl(color.r, color.g, color.b);
  const { h, s } = hsl;

  if (s > 70) {
    return 'vibrant';
  }

  if ((h >= 0 && h <= 60) || (h >= 300 && h <= 360)) {
    return 'warm';
  }

  if (h >= 180 && h <= 270) {
    return 'cool';
  }

  return 'neutral';
}

function adjustToColorSystem(color: RGB, preference: ColorSystemPreference): RGB {
  if (!preference.temperature) {
    return color;
  }

  const hsl = rgbToHsl(color.r, color.g, color.b);
  let { h, s, l } = hsl;

  // “适度偏移”，保留原色氛围
  switch (preference.temperature) {
    case 'warm':
      // 向暖色偏移 (红/黄/橙)
      if (h > 60 && h < 300) {
        h = h > 180 ? (h + 20) % 360 : (h - 20 + 360) % 360;
      }
      s = Math.min(100, s + 10);
      break;

    case 'cool':
      // 向冷色偏移 (蓝/青)
      if (h < 180 || h > 270) {
        h = (h + 180) % 360; // 粗略取补色方向
        h = h < 180 ? Math.max(180, h) : Math.min(270, h);
      }
      s = Math.min(100, s + 5);
      break;

    case 'neutral':
      // 降低饱和度，使色彩更温和
      s = Math.max(0, s - 30);
      break;

    case 'vibrant':
      // 提高饱和度，调整亮度到中等偏亮
      s = Math.min(100, s + 30);
      l = Math.max(40, Math.min(70, l));
      break;
  }

  // 确保亮度在合理范围内
  l = Math.max(15, Math.min(85, l));

  return hslToRgb(h, s, l);
}

/**
 * 根据偏好设置获取目标亮度值
 * @param preference 明暗偏好设置，可以是 'dark', 'light', 'auto' 或 [min, max] 范围
 * @param originalLightness 原始亮度值 (0-100)
 * @returns 目标亮度值 (0-100)
 */
function getTargetLightness(preference: BrightnessPreference, originalLightness?: number): number {
  // 如果是数值范围 [min, max]
  if (Array.isArray(preference)) {
    const [min, max] = preference;
    if (originalLightness !== undefined) {
      // 如果当前亮度已在范围内，则维持原样
      if (originalLightness >= min && originalLightness <= max) {
        return originalLightness;
      }
      // 否则取最接近的边界值
      return originalLightness < min ? min : max;
    }
    // 未提供原始亮度时，取范围中间值
    return (min + max) / 2;
  }

  // 处理预设字符串偏好
  switch (preference) {
    case 'dark':
      return 20; // 深色模式目标亮度
    case 'light':
      return 80; // 浅色模式目标亮度
    case 'auto':
      if (originalLightness !== undefined) {
        // 自动模式：根据原色明暗，推导出对比度更高的亮度目标
        return originalLightness < 50 ? 25 : 75;
      }
      return 50;
    default:
      return 50;
  }
}

function adjustBrightness(color: RGB, preference: BrightnessPreference): RGB {
  const hsl = rgbToHsl(color.r, color.g, color.b);
  const targetL = getTargetLightness(preference, hsl.l);
  const adjustment = targetL - hsl.l;
  const adjusted = adjustLightness(hsl, adjustment);
  return hslToRgb(adjusted.h, adjusted.s, adjusted.l);
}

/**
 * 计算两个颜色在 HSL 空间中的欧几里得距离
 * 用于评估背景色与原色的相似度
 * @param hsl1 第一个颜色的 HSL 值
 * @param hsl2 第二个颜色的 HSL 值
 * @returns 距离值
 */
function calculateHSLDistance(hsl1: HSL, hsl2: HSL): number {
  // 考虑到色相是环形的 (0-360)
  let dh = Math.abs(hsl1.h - hsl2.h);
  if (dh > 180) dh = 360 - dh;
  
  // 归一化处理，使各维度权重合理
  // 色相权重 1.0, 饱和度权重 0.5, 亮度权重 0.8 (通常亮度差异对视觉融合影响更大)
  return Math.sqrt(
    Math.pow(dh / 360, 2) * 1.0 +
    Math.pow((hsl1.s - hsl2.s) / 100, 2) * 0.5 +
    Math.pow((hsl1.l - hsl2.l) / 100, 2) * 0.8
  );
}

function getHarmonyColors(baseColor: RGB, harmonyType: HarmonyType): RGB[] {
  const hsl = rgbToHsl(baseColor.r, baseColor.g, baseColor.b);
  const colors: RGB[] = [];

  switch (harmonyType) {
    case 'original':
      colors.push(baseColor);
      break;
    case 'analogous':
      colors.push(
        hslToRgb((hsl.h - 30 + 360) % 360, hsl.s, hsl.l),
        baseColor,
        hslToRgb((hsl.h + 30) % 360, hsl.s, hsl.l)
      );
      break;
    case 'complementary':
      colors.push(
        baseColor,
        hslToRgb((hsl.h + 180) % 360, hsl.s, hsl.l)
      );
      break;
    case 'triadic':
      colors.push(
        baseColor,
        hslToRgb((hsl.h + 120) % 360, hsl.s, hsl.l),
        hslToRgb((hsl.h + 240) % 360, hsl.s, hsl.l)
      );
      break;
    case 'split-complementary':
      colors.push(
        baseColor,
        hslToRgb((hsl.h + 150) % 360, hsl.s, hsl.l),
        hslToRgb((hsl.h + 210) % 360, hsl.s, hsl.l)
      );
      break;
    case 'tetradic':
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

function adjustLightness(hsl: HSL, adjustment: number): HSL {
  return {
    h: hsl.h,
    s: hsl.s,
    l: Math.max(0, Math.min(100, hsl.l + adjustment)),
  };
}

class AutoTintura implements AutoTinturaInstance {
  private options: TinturaOptions;

  constructor(options: TinturaOptions = {}) {
    this.options = {
      sampleSize: options.sampleSize || 100,
      threshold: options.threshold || 10,
      colorFormat: options.colorFormat || 'hex',
    };
  }

  public async analyze(imageSource: ImageSource): Promise<BackgroundColorResult> {
    const rgb = await this.extractDominantColor(imageSource);
    const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
    return {
      dominantColor: rgb,
      hsl,
      hex: rgbToHex(rgb.r, rgb.g, rgb.b),
      confidence: 0.85, // TODO 这里的 confidence 暂时硬编码，后续可根据聚类大小计算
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
  public async getSmartBackground(
    imageSource: ImageSource,
    options: SmartBackgroundOptions = {}
  ): Promise<SmartBackgroundResult> {
    const {
      includeEdgeBackground = true,
      isGradient = true,
      gradientDirection = 'vertical',
      maxProcessingSize = this.options.maxProcessingSize,
      ...restOptions
    } = options;

    // 计算最终生效的最大处理尺寸（用户传入优先，其次取实例配置，最后兜底 1000）
    const effectiveMaxSize = maxProcessingSize || this.options.maxProcessingSize || 1000;

    // 1. 创建单个提取器并一次性解码分析（单次解码多次分析，避免重复加载图片）
    // 使用较大的 edgeWidth 和 gaussian 权重函数，使边缘颜色影响更平滑地过渡到中心
    const extractorOptions: ImageColorExtractorOptions = {
      maxProcessingSize: effectiveMaxSize,
      // 过滤掉不支持的 'hex' 格式，确保底层提取器只处理它能识别的 rgb/hsl
      colorFormat: this.options.colorFormat === 'hex' ? 'rgb' : this.options.colorFormat as 'rgb' | 'hsl',
      // 图片尺寸的 10% 作为边缘宽度（最小 50 像素）
      edgeWidth: Math.max(50, Math.floor(effectiveMaxSize * 0.1)),
      weightFunction: 'gaussian',
      gaussianSigma: 40, // 控制高斯衰减速度，值越大衰减越慢
    };
    const extractor = new ImageColorExtractor(extractorOptions);

    // 单次解码：同时得到全局主色、边缘加权主题色与四边缘色
    const { dominantColor, weightedThemeColor, edgeColors } = await extractor.analyzeImage(imageSource);

    // 2. 基于全局主色构造 dominantColor 字段（不再重复解析图片）
    const dominantHsl = rgbToHsl(dominantColor.r, dominantColor.g, dominantColor.b);
    const dominantColorResult: BackgroundColorResult = {
      dominantColor,
      hsl: dominantHsl,
      hex: rgbToHex(dominantColor.r, dominantColor.g, dominantColor.b),
      confidence: 0.85, // TODO 这里的 confidence 暂时硬编码，后续可根据聚类大小计算
    };

    // 3. 基于边缘加权主题色生成纯色背景
    // 默认使用 'seamless' 策略和 'original' 和谐类型，以确保背景与边缘无缝衔接
    const solidBackground = this.generateSolidBackground(
      weightedThemeColor,
      restOptions
    );

    const result: SmartBackgroundResult = {
      dominantColor: dominantColorResult,
      solidBackground,
    };

    // 4. (可选) 基于边缘色生成边缘背景（渐变或边缘纯色）
    if (includeEdgeBackground) {
      if (isGradient) {
        result.edgeBackground = this.generateGradient(
          edgeColors,
          gradientDirection,
          restOptions.colorSystemPreference
        );
      } else {
        // 如果不是渐变，取四边主色的平均值作为纯色背景
        const avgR = Math.round((edgeColors.top.r + edgeColors.bottom.r + edgeColors.left.r + edgeColors.right.r) / 4);
        const avgG = Math.round((edgeColors.top.g + edgeColors.bottom.g + edgeColors.left.g + edgeColors.right.g) / 4);
        const avgB = Math.round((edgeColors.top.b + edgeColors.bottom.b + edgeColors.left.b + edgeColors.right.b) / 4);

        result.edgeBackground = {
          type: 'solid',
          color: { r: avgR, g: avgG, b: avgB },
          // 补齐 SolidColorResult 结构要求的字段（对比度按边缘平均色与全局主色计算）
          contrastWithImage: Math.round(calculateWCAGContrast(dominantColor, { r: avgR, g: avgG, b: avgB }) * 100) / 100,
          harmonyType: 'original',
          cssValue: `rgb(${avgR}, ${avgG}, ${avgB})`,
        };
      }
    }

    return result;
  }

  public setOptions(options: TinturaOptions): void {
    this.options = { ...this.options, ...options };
  }

  public getOptions(): TinturaOptions {
    return { ...this.options };
  }

  public async extractDominantColor(imageSource: ImageSource): Promise<RGB> {
    // 显式提取属性以消除类型不匹配警告
    // 注意：如果以后 TinturaOptions 或 ImageColorExtractorOptions 增加了共有属性，一定要此处同步透传
    const extractorOptions: ImageColorExtractorOptions = {
      maxProcessingSize: this.options.maxProcessingSize,
      // 过滤掉不支持的 'hex' 格式，确保底层提取器只处理它能识别的 rgb/hsl
      colorFormat: this.options.colorFormat === 'hex' ? 'rgb' : this.options.colorFormat as 'rgb' | 'hsl'
    };

    const extractor = new ImageColorExtractor(extractorOptions);
    return extractor.extractDominantColor(imageSource);
  }

  public generateSolidBackground(
    dominantColor: RGB,
    options: GenerateSolidBackgroundOptions = {}
  ): SolidColorResult {
    const {
      harmonyType = 'original', // 默认改回 original，保持与边缘一致
      selectionStrategy = 'seamless', // 默认使用无缝模式，追求最接近原色
      minContrast = 3,
      maxContrast = 10,
      lightnessAdjustment = -15,
      brightnessPreference,
      colorSystemPreference,
    } = options;

    const dominantHsl = rgbToHsl(dominantColor.r, dominantColor.g, dominantColor.b);
    const harmonyColors = getHarmonyColors(dominantColor, harmonyType);

    let bestBackground: RGB = dominantColor;
    let bestContrast = 0;
    let minDistance = Infinity; // 用于 seamless 策略

    for (const hColor of harmonyColors) {
      const baseHsl = rgbToHsl(hColor.r, hColor.g, hColor.b);

      // 亮度搜索范围：在 lightnessAdjustment 范围内寻找
      for (let adjust = lightnessAdjustment; adjust <= -lightnessAdjustment; adjust += 5) {
        const adjustedHsl = adjustLightness(baseHsl, adjust);
        const bgColor = hslToRgb(adjustedHsl.h, adjustedHsl.s, adjustedHsl.l);
        const contrast = calculateWCAGContrast(dominantColor, bgColor);

        // 基础校验：必须满足对比度范围
        if (contrast >= minContrast && contrast <= maxContrast) {
          if (selectionStrategy === 'contrast') {
            // 策略 A: 追求最大对比度 (旧版默认)
            if (contrast > bestContrast) {
              bestContrast = contrast;
              bestBackground = bgColor;
            }
          } else {
            // 策略 B: 追求最接近原色 (新版默认)
            const distance = calculateHSLDistance(dominantHsl, adjustedHsl);
            if (distance < minDistance) {
              minDistance = distance;
              bestBackground = bgColor;
              bestContrast = contrast; // 记录对应的对比度
            }
          }
        }
      }
    }

    // 兜底逻辑：如果没有找到满足对比度的颜色
    if (bestContrast === 0 || (selectionStrategy === 'seamless' && minDistance === Infinity)) {
      // 对于低饱和度颜色（灰色系），需要特殊处理
      let fallbackL: number;
      let fallbackS: number = dominantHsl.s;
      
      if (dominantHsl.s < 20) {
        // 低饱和度颜色：根据原始亮度生成对比度合适的灰色
        if (dominantHsl.l < 30) {
          // 深色灰色/黑色 → 生成中灰色背景
          fallbackL = 50;
          fallbackS = 5; // 添加少量饱和度避免完全灰色
        } else if (dominantHsl.l > 70) {
          // 浅色灰色/白色 → 生成中灰色背景
          fallbackL = 40;
          fallbackS = 5;
        } else {
          // 中等灰色 → 根据方向生成对比色
          fallbackL = dominantHsl.l > 50 ? 20 : 80;
        }
      } else {
        // 正常颜色：根据原始亮度生成对比色
        fallbackL = dominantHsl.l > 50 ? 10 : 90;
      }
      
      bestBackground = hslToRgb(dominantHsl.h, fallbackS, fallbackL);
      bestContrast = calculateWCAGContrast(dominantColor, bestBackground);
    }

    // 应用偏好设置
    if (brightnessPreference) {
      bestBackground = adjustBrightness(bestBackground, brightnessPreference);
      // 重新计算对比度，因为亮度被强制修改了
      bestContrast = calculateWCAGContrast(dominantColor, bestBackground);
    }

    if (colorSystemPreference) {
      bestBackground = adjustToColorSystem(bestBackground, colorSystemPreference);
      bestContrast = calculateWCAGContrast(dominantColor, bestBackground);
    }

    return {
      type: 'solid',
      color: bestBackground,
      contrastWithImage: Math.round(bestContrast * 100) / 100,
      harmonyType,
      selectionStrategy,
      cssValue: `rgb(${bestBackground.r}, ${bestBackground.g}, ${bestBackground.b})`,
    };
  }

  public generateGradient(edgeColors: EdgeColors, direction: GradientDirection = 'vertical', colorSystemPreference?: ColorSystemPreference): GradientResult {
    let colors: GradientColorStop[] = [];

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
      case 'vertical':
        colors = [
          { offset: 0, color: adjustedTop },
          { offset: 1, color: adjustedBottom },
        ];
        break;

      case 'horizontal':
        colors = [
          { offset: 0, color: adjustedLeft },
          { offset: 1, color: adjustedRight },
        ];
        break;

      case 'corners':
        colors = [
          { offset: 0, color: adjustedTop },
          { offset: 0.33, color: adjustedRight },
          { offset: 0.66, color: adjustedBottom },
          { offset: 1, color: adjustedLeft },
        ];
        break;

      default:
        colors = [
          { offset: 0, color: adjustedTop },
          { offset: 1, color: adjustedBottom },
        ];
    }

    let cssDirection: string;
    let cssValue: string;

    switch (direction) {
      case 'vertical':
        cssDirection = 'to bottom';
        cssValue = `linear-gradient(${cssDirection}, rgb(${colors[0].color.r},${colors[0].color.g},${colors[0].color.b}), rgb(${colors[1].color.r},${colors[1].color.g},${colors[1].color.b}))`;
        break;
      case 'horizontal':
        cssDirection = 'to right';
        cssValue = `linear-gradient(${cssDirection}, rgb(${colors[0].color.r},${colors[0].color.g},${colors[0].color.b}), rgb(${colors[1].color.r},${colors[1].color.g},${colors[1].color.b}))`;
        break;
      case 'corners':
        cssDirection = 'to bottom right';
        cssValue = `linear-gradient(${cssDirection}, rgb(${colors[0].color.r},${colors[0].color.g},${colors[0].color.b}) 0%, rgb(${colors[1].color.r},${colors[1].color.g},${colors[1].color.b}) 33%, rgb(${colors[2].color.r},${colors[2].color.g},${colors[2].color.b}) 66%, rgb(${colors[3].color.r},${colors[3].color.g},${colors[3].color.b}) 100%)`;
        break;
      default:
        cssDirection = 'to bottom';
        cssValue = `linear-gradient(${cssDirection}, rgb(${colors[0].color.r},${colors[0].color.g},${colors[0].color.b}), rgb(${colors[1].color.r},${colors[1].color.g},${colors[1].color.b}))`;
    }

    return {
      type: 'gradient',
      direction,
      colors,
      cssValue,
    };
  }

  public static rgbToHex = rgbToHex;
  public static rgbToHsl = rgbToHsl;
  public static classifyColorTemperature = classifyColorTemperature;
  public static adjustToColorSystem = adjustToColorSystem;

  public static checkBrowserSupport(): BrowserSupportResult {
    const compatibility: BrowserCompatibility = {
      canvasSupported: false,
      canvas2DSupported: false,
      imageDataSupported: false,
      crossOriginSupported: false,
      webpSupported: null,
      taintedCanvasSupported: false,
      browserName: 'unknown',
      browserVersion: null,
      os: 'unknown',
      isMobile: false,
      issues: [],
    };

    const errors: string[] = [];
    const warnings: string[] = [];

    if (typeof window === 'undefined' || typeof document === 'undefined') {
      errors.push('Browser environment not detected');
      return { supported: false, compatibility, errors, warnings };
    }

    const ua = navigator.userAgent;
    compatibility.isMobile = /mobile|android|iphone|ipad|tablet/i.test(ua);

    if (/edge/i.test(ua)) {
      compatibility.browserName = 'Edge';
      const match = ua.match(/edge\/(\d+)/i);
      compatibility.browserVersion = match ? match[1] : null;
    } else if (/chrome/i.test(ua)) {
      compatibility.browserName = 'Chrome';
      const match = ua.match(/chrome\/(\d+)/i);
      compatibility.browserVersion = match ? match[1] : null;
    } else if (/firefox/i.test(ua)) {
      compatibility.browserName = 'Firefox';
      const match = ua.match(/firefox\/(\d+)/i);
      compatibility.browserVersion = match ? match[1] : null;
    } else if (/safari/i.test(ua) && !/chrome/i.test(ua)) {
      compatibility.browserName = 'Safari';
      const match = ua.match(/version\/(\d+)/i);
      compatibility.browserVersion = match ? match[1] : null;
    } else if (/msie|trident/i.test(ua)) {
      compatibility.browserName = 'IE';
      const match = ua.match(/(?:msie |rv:)(\d+)/i);
      compatibility.browserVersion = match ? match[1] : null;
    }

    if (/windows/i.test(ua)) {
      compatibility.os = 'Windows';
    } else if (/mac/i.test(ua)) {
      compatibility.os = 'macOS';
    } else if (/linux/i.test(ua)) {
      compatibility.os = 'Linux';
    } else if (/android/i.test(ua)) {
      compatibility.os = 'Android';
    } else if (/ios|iphone|ipad/i.test(ua)) {
      compatibility.os = 'iOS';
    }

    try {
      const testCanvas = document.createElement('canvas');
      compatibility.canvasSupported = !!testCanvas;
    } catch (e) {
      compatibility.issues.push('Canvas creation failed');
    }

    try {
      const testCanvas = document.createElement('canvas');
      const testCtx = testCanvas.getContext('2d');
      compatibility.canvas2DSupported = !!testCtx;

      if (testCtx) {
        const testImageData = testCtx.createImageData(1, 1);
        compatibility.imageDataSupported = !!testImageData;
      }
    } catch (e) {
      compatibility.issues.push('Canvas 2D context not available');
    }

    try {
      const img = new Image();
      compatibility.crossOriginSupported = img.crossOrigin !== undefined;
    } catch (e) {
      compatibility.issues.push('Cross-origin attribute not supported');
    }

    try {
      const testCanvas = document.createElement('canvas');
      testCanvas.width = 1;
      testCanvas.height = 1;
      const testCtx = testCanvas.getContext('2d');
      if (testCtx) {
        testCtx.fillStyle = 'red';
        testCtx.fillRect(0, 0, 1, 1);
        const dataUrl = testCanvas.toDataURL('image/webp');
        compatibility.webpSupported = dataUrl.startsWith('data:image/webp');
      }
    } catch (e) {
      compatibility.webpSupported = false;
    }

    try {
      // 修正：原逻辑 `!dataUrl.includes('data:')` 恒为 false，属于错误实现。
      // 正确做法：画一个同源的 data URL 图片（data URL 不会污染 canvas），
      // 然后尝试 getImageData 读取像素，成功说明“读取像素”能力可用，抛 SecurityError 则说明受限。
      const testCanvas = document.createElement('canvas');
      testCanvas.width = 1;
      testCanvas.height = 1;
      const testCtx = testCanvas.getContext('2d');
      if (testCtx) {
        // 1x1 透明 GIF 的 data URL，作为同源图片资源绘制（异步加载不影响同步检测结果）
        const testImage = new Image();
        testImage.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAUEBAAAACwAAAAAAQABAAACAkQBADs=';
        testCtx.drawImage(testImage, 0, 0, 1, 1);
        // 尝试读取像素：同源 canvas 未被污染时 getImageData 必然成功
        testCtx.getImageData(0, 0, 1, 1);
        compatibility.taintedCanvasSupported = true;
      }
    } catch (e) {
      // 捕获 SecurityError 等异常，说明像素读取能力不可用
      compatibility.taintedCanvasSupported = false;
    }

    if (!compatibility.canvasSupported) {
      errors.push('Canvas API is not supported in this browser');
    }
    if (!compatibility.canvas2DSupported) {
      errors.push('Canvas 2D Context is not available');
    }
    if (!compatibility.imageDataSupported) {
      warnings.push('ImageData API may not be fully supported');
    }
    if (compatibility.webpSupported === false) {
      warnings.push('WebP format is not supported, using PNG/JPEG fallback');
    }

    const supported = compatibility.canvasSupported && compatibility.canvas2DSupported;

    return { supported, compatibility, errors, warnings };
  }
}

/**
 * 像素总量上限（模块级常量）
 * 用于防止极端大图（如亿级像素照片）在缩放前导致内存溢出。
 * 缩放时保证缩放后的总像素数不超过该值。
 */
const MAX_PIXELS = 2000000;

/**
 * 采样得到的像素点数据结构
 * @property {number} r - 红色通道值 (0-255)
 * @property {number} g - 绿色通道值 (0-255)
 * @property {number} b - 蓝色通道值 (0-255)
 * @property {number} [weight] - 距离加权采样时的权重值 (0-1)，非加权采样时不存在
 */
export interface RGBPixel {
  r: number;
  g: number;
  b: number;
  weight?: number; // 增加权重属性，用于距离加权采样
}

interface Cluster {
  pixels: RGBPixel[];
  centroid: RGBPixel;
  size: number;
}

class ImageColorExtractor {
  private options: Required<ImageColorExtractorOptions> & { clearCanvasAfterUse: boolean };
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private imageWidth: number = 0;
  private imageHeight: number = 0;

  /**
   * 构造图像颜色提取器
   * 注意：构造时不会立即创建 canvas，而是在首次使用时通过 ensureCanvas 延迟创建，
   * 从而避免在 SSR/Node 等无 DOM 环境下构造即报错。
   * @param options 提取器配置，参考 ImageColorExtractorOptions
   */
  constructor(options: ImageColorExtractorOptions & { clearCanvasAfterUse?: boolean } = {}) {
    this.options = {
      edgeWidth: options.edgeWidth || 10,
      colorFormat: options.colorFormat || 'rgb',
      minClusterSize: options.minClusterSize || 5,
      kMeansIterations: options.kMeansIterations || 10,
      maxProcessingSize: options.maxProcessingSize || 1000,
      // 像素总量上限，默认 2000000（防止极端大图导致内存溢出）
      maxPixels: options.maxPixels || MAX_PIXELS,
      weightFunction: options.weightFunction || 'linear',
      gaussianSigma: options.gaussianSigma || 30,
      clearCanvasAfterUse: options.clearCanvasAfterUse !== false,
    };
    // canvas 与 ctx 延迟到 ensureCanvas 中创建，避免 SSR/Node 环境构造即失败
  }

  /**
   * 确保内部 canvas 与 2D 上下文已创建（延迟初始化）
   * 所有使用 this.ctx / this.canvas 的方法在访问前都应调用本方法。
   * @throws 当运行环境无 DOM（document 未定义，如 SSR/Node）时抛出友好错误
   */
  private ensureCanvas(): void {
    // 环境检测：无 DOM 时直接抛出友好错误，便于定位问题
    if (typeof document === 'undefined') {
      throw new Error('AutoTintura/ImageColorExtractor 仅支持浏览器环境，当前检测不到 DOM（document 未定义），可能运行在 SSR/Node 环境');
    }
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
    }
    if (!this.ctx) {
      // willReadFrequently 提示浏览器该 canvas 会被频繁读取像素，优化读取性能
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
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
  private async loadImage(source: ImageSource): Promise<HTMLImageElement | ImageData> {
    // 判断 HTMLImageElement（跨环境兜底：通过 tagName === 'IMG' 且存在 naturalWidth 属性识别）
    if (
      (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) ||
      ((source as any)?.tagName === 'IMG' && 'naturalWidth' in (source as object))
    ) {
      const img = source as HTMLImageElement;
      // 已完整加载的图片直接复用，避免重复请求
      if (img.complete && img.naturalWidth > 0) {
        return img;
      }
      return this.loadImageFromURL(img.src);
    }

    // 判断 HTMLCanvasElement（跨环境兜底：通过 tagName === 'CANVAS' 且存在 getContext 方法识别）
    if (
      (typeof HTMLCanvasElement !== 'undefined' && source instanceof HTMLCanvasElement) ||
      ((source as any)?.tagName === 'CANVAS' && typeof (source as any).getContext === 'function')
    ) {
      const canvasEl = source as HTMLCanvasElement;
      const ctx = canvasEl.getContext('2d');
      if (ctx) {
        return ctx.getImageData(0, 0, canvasEl.width, canvasEl.height);
      }
      throw new Error('Cannot get context from canvas');
    }

    // 判断 ImageData（跨环境兜底：通过 data / width / height 属性存在性识别）
    if (
      (typeof ImageData !== 'undefined' && source instanceof ImageData) ||
      (!!(source as any) && 'data' in (source as any) && 'width' in (source as any) && 'height' in (source as any))
    ) {
      return source as ImageData;
    }

    // 字符串（图片 URL）走 URL 加载流程
    if (typeof source === 'string') {
      return this.loadImageFromURL(source);
    }

    throw new Error('Unsupported image source type');
  }

  private async loadImageFromURL(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      // 漏洞修复：添加 crossOrigin 处理，但注意这取决于服务端支持
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = (e) => {
        const isCrossOrigin = url.startsWith('http://') || url.startsWith('https://');
        if (isCrossOrigin) {
          const errorMsg = `Failed to load cross-origin image from URL: ${url}. ` +
            'Ensure the image server allows cross-origin requests (CORS).';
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
  private calculateScale(srcWidth: number, srcHeight: number): number {
    const { maxProcessingSize, maxPixels } = this.options;
    // 长边不超过 maxProcessingSize 所需的缩放比
    const scaleBySize = maxProcessingSize / Math.max(srcWidth, srcHeight);
    // 总像素不超过 maxPixels 所需的缩放比（宽高按同一比例缩放，等比不变形）
    const scaleByPixels = srcWidth * srcHeight > 0
      ? Math.sqrt(maxPixels / (srcWidth * srcHeight))
      : 1;
    // 取三者最小值：既不允许放大（<= 1），也要同时满足长边与像素总量的双重约束
    return Math.min(1, scaleBySize, scaleByPixels);
  }

  /**
   * 将图片绘制到内部 canvas 上（绘制前按需缩放）
   * 当源图片长边超过 maxProcessingSize 或总像素超过 MAX_PIXELS 时，
   * 会等比例缩放后再绘制，同时更新 this.imageWidth / this.imageHeight 为缩放后尺寸。
   * @param source 待绘制的图片元素或像素数据
   * @throws canvas 2D 上下文不可用、运行环境无 DOM 时抛出错误
   */
  private drawImageToCanvas(source: HTMLImageElement | ImageData): void {
    // 确保 canvas 与 2D 上下文已创建（延迟初始化 + 环境检测）
    this.ensureCanvas();
    if (!this.ctx || !this.canvas) {
      throw new Error('Canvas 2D context not available');
    }

    if (source instanceof HTMLImageElement) {
      // 计算缩放比并得到缩放后尺寸（长边与像素总量双重保护）
      const scale = this.calculateScale(source.naturalWidth, source.naturalHeight);
      const drawWidth = Math.max(1, Math.round(source.naturalWidth * scale));
      const drawHeight = Math.max(1, Math.round(source.naturalHeight * scale));
      // 同步更新实例记录的图片尺寸（后续采样依赖）
      this.imageWidth = drawWidth;
      this.imageHeight = drawHeight;
      this.canvas.width = drawWidth;
      this.canvas.height = drawHeight;
      // 按缩放后尺寸绘制，超出限制的图片会被等比例缩小
      this.ctx.drawImage(source, 0, 0, drawWidth, drawHeight);
    } else {
      // ImageData 分支：putImageData 不支持缩放，先绘制到临时 canvas 再按缩放后尺寸 drawImage 自己
      const scale = this.calculateScale(source.width, source.height);
      const drawWidth = Math.max(1, Math.round(source.width * scale));
      const drawHeight = Math.max(1, Math.round(source.height * scale));
      this.imageWidth = drawWidth;
      this.imageHeight = drawHeight;
      this.canvas.width = drawWidth;
      this.canvas.height = drawHeight;

      // 无需缩放（尺寸一致）时直接 putImageData，减少一次绘制开销
      if (source.width === drawWidth && source.height === drawHeight) {
        this.ctx.putImageData(source, 0, 0);
      } else {
        // 需要缩放：先 putImageData 到临时 canvas，再 drawImage 按缩放尺寸绘制
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = source.width;
        tempCanvas.height = source.height;
        const tempCtx = tempCanvas.getContext('2d');
        if (!tempCtx) {
          throw new Error('Canvas 2D context not available');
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
  private clearCanvas(): void {
    // 确保 canvas 与 2D 上下文已创建（canvas 可能为 null，如从未绘制过图片）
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
  private calculateWeight(distance: number): number {
    const { weightFunction, edgeWidth, gaussianSigma } = this.options;
    
    if (weightFunction === 'gaussian') {
      // 高斯衰减: weight = exp(-d^2 / (2 * sigma^2))
      return Math.exp(-(distance * distance) / (2 * gaussianSigma * gaussianSigma));
    }
    
    // 默认线性衰减: weight = 1 - (d / edgeWidth)
    return Math.max(0, 1 - (distance / edgeWidth));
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
  private sampleEdgeRegion(
    imageData: ImageData,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    edge: 'top' | 'bottom' | 'left' | 'right'
  ): RGBPixel[] {
    const data = imageData.data;
    const fullWidth = imageData.width;
    const pixels: RGBPixel[] = [];

    // 遍历采样区域内的每个像素
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        // 计算相对整图数据的像素索引（RGBA 4 通道）
        const idx = ((sy + y) * fullWidth + (sx + x)) * 4;
        const a = data[idx + 3];

        // 过滤透明像素 (Alpha < 128)
        if (a < 128) continue;

        // 计算到对应边缘的距离（相对采样区域）
        let distance = 0;
        switch (edge) {
          case 'top': distance = y; break;
          case 'bottom': distance = sh - 1 - y; break;
          case 'left': distance = x; break;
          case 'right': distance = sw - 1 - x; break;
        }

        const weight = this.calculateWeight(distance);

        pixels.push({
          r: data[idx],
          g: data[idx + 1],
          b: data[idx + 2],
          weight: weight,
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
  private sampleEdgePixels(edge: 'top' | 'bottom' | 'left' | 'right'): RGBPixel[] {
    // 确保 canvas 与 2D 上下文已创建
    this.ensureCanvas();
    if (!this.ctx) {
      throw new Error('Canvas context not available');
    }

    const { edgeWidth } = this.options;

    // 计算对应边缘的采样区域（仅读取必要区域，减少 getImageData 的开销）
    let sx = 0, sy = 0, sw = this.imageWidth, sh = this.imageHeight;
    switch (edge) {
      case 'top':
        sh = Math.min(edgeWidth, this.imageHeight);
        break;
      case 'bottom':
        sy = Math.max(0, this.imageHeight - edgeWidth);
        sh = this.imageHeight - sy;
        break;
      case 'left':
        sw = Math.min(edgeWidth, this.imageWidth);
        break;
      case 'right':
        sx = Math.max(0, this.imageWidth - edgeWidth);
        sw = this.imageWidth - sx;
        break;
    }

    try {
      // 读取对应边缘区域的像素数据
      const imageData = this.ctx.getImageData(sx, sy, sw, sh);
      // 复用统一的边缘区域采样逻辑（切片数据相对自身坐标为 0,0 起点）
      return this.sampleEdgeRegion(imageData, 0, 0, sw, sh, edge);
    } catch (e) {
      // 处理 Tainted Canvas 报错
      console.warn('***sampleEdgePixels 获取像素数据失败，可能是跨域导致', e);
      return [];
    }
  }

  private kMeansClustering(pixels: RGBPixel[], k: number = 3): Cluster[] {
    if (pixels.length === 0) {
      return [];
    }

    const centroids: RGBPixel[] = this.initializeCentroids(pixels, k);
    let clusters: Cluster[] = [];

    for (let iteration = 0; iteration < this.options.kMeansIterations; iteration++) {
      clusters = centroids.map(c => ({ pixels: [], centroid: { ...c }, size: 0 }));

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

      centroids.splice(0, centroids.length, ...clusters.map(c => c.centroid));
    }

    return clusters.filter((c: Cluster) => c.size >= this.options.minClusterSize)
      .sort((a: Cluster, b: Cluster) => b.size - a.size);
  }

  /**
   * 初始化聚类中心（使用 K-Means++ 思想）
   * @param pixels 像素列表
   * @param k 聚类数量
   * @returns 初始质心列表
   */
  private initializeCentroids(pixels: RGBPixel[], k: number): RGBPixel[] {
    if (pixels.length === 0) return [];
    
    // 第一个质心随机选择（或选择权重最大的）
    const centroids: RGBPixel[] = [ { ...pixels[Math.floor(Math.random() * pixels.length)] } ];

    for (let i = 1; i < k; i++) {
      let maxDist = -1;
      let nextCentroidIdx = 0;

      // 寻找距离当前所有质心最远的点作为下一个质心 (K-Means++ 简化版)
      // 在实际应用中，通常按距离平方的概率分布选择，这里为了性能做简化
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
  private colorDistance(c1: RGBPixel, c2: RGBPixel): number {
    // 使用平方距离提高性能，比较大小时不需要开方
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
  private calculateCentroid(pixels: RGBPixel[]): RGBPixel {
    let sumR = 0, sumG = 0, sumB = 0, totalWeight = 0;

    for (const p of pixels) {
      const w = p.weight !== undefined ? p.weight : 1;
      sumR += p.r * w;
      sumG += p.g * w;
      sumB += p.b * w;
      totalWeight += w;
    }

    if (totalWeight === 0) return { r: 0, g: 0, b: 0 };

    return {
      r: Math.round(sumR / totalWeight),
      g: Math.round(sumG / totalWeight),
      b: Math.round(sumB / totalWeight),
    };
  }

  private getDominantColorFromClusters(clusters: Cluster[]): RGB {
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
  public async extractThemeColorWithEdgeWeight(imageSource: ImageSource): Promise<RGB> {
    // 单次解码图片（内部完成加载与缩放绘制）
    const imageData = await this.decodeToImageData(imageSource);
    try {
      // 使用边缘加权采样（weighted=true）+ 5 个聚类中心提取加权主题色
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
  public async extractEdgeColors(imageSource: ImageSource): Promise<EdgeColors> {
    // 单次解码图片（内部完成加载与缩放绘制，确保 canvas 上已绘制缩放后的图片）
    await this.decodeToImageData(imageSource);

    const edges: ('top' | 'bottom' | 'left' | 'right')[] = ['top', 'bottom', 'left', 'right'];
    const edgeColors: EdgeColors = {
      top: { r: 0, g: 0, b: 0 },
      bottom: { r: 0, g: 0, b: 0 },
      left: { r: 0, g: 0, b: 0 },
      right: { r: 0, g: 0, b: 0 },
    };

    try {
      // 保留原有 sampleEdgePixels 逻辑：从 canvas 上按边缘区域读取并加权采样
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
  public async extractDominantColor(imageSource: ImageSource): Promise<RGB> {
    // 单次解码图片（内部完成加载与缩放绘制）
    const imageData = await this.decodeToImageData(imageSource);
    try {
      // 根据配置决定是否使用边缘加权采样（weightFunction 合并后恒有值，默认 'linear'）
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
  private samplePixels(imageData: ImageData, weighted: boolean): RGBPixel[] {
    // 优先使用 imageData 自身尺寸，缩放后应与 this.imageWidth/Height 一致，用自身更稳妥
    const { width, height } = imageData;
    const data = imageData.data;
    const pixels: RGBPixel[] = [];

    // 动态计算采样步长，确保处理效率（约 1 万个采样点）
    const step = Math.max(1, Math.floor((width * height) / 10000));

    for (let y = 0; y < height; y += step) {
      for (let x = 0; x < width; x += step) {
        const idx = (y * width + x) * 4;
        const a = data[idx + 3];

        // 过滤透明像素 (Alpha < 128)
        if (a < 128) continue;

        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];

        // 过滤极端黑白色（背景干扰）
        if (r < 10 && g < 10 && b < 10) continue;
        if (r > 245 && g > 245 && b > 245) continue;

        if (weighted) {
          // 计算像素点到最近边缘的距离: min(x, y, width-1-x, height-1-y)
          const distToEdge = Math.min(x, y, width - 1 - x, height - 1 - y);
          // 应用权重函数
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
  private async decodeToImageData(source: ImageSource): Promise<ImageData> {
    // 1. 加载图片（含跨环境类型识别）
    const img = await this.loadImage(source);
    // 2. 绘制到 canvas（含按需缩放与像素上限保护）
    this.drawImageToCanvas(img);
    // 3. 确保 canvas 与 2D 上下文可用
    this.ensureCanvas();
    if (!this.ctx) {
      throw new Error('Canvas 2D context not available');
    }
    try {
      // 4. 读取整图像素数据
      const imageData = this.ctx.getImageData(0, 0, this.imageWidth, this.imageHeight);
      return imageData;
    } catch (e) {
      // 捕获 Tainted Canvas（跨域污染）异常并抛出友好错误，不打印冗余堆栈
      console.error('***decodeToImageData 获取像素数据失败，可能是跨域导致 Canvas 被污染');
      throw new Error('无法读取图片像素数据，可能是图片跨域导致 Canvas 被污染（Tainted Canvas）。请确保图片服务器支持 CORS 或使用同源图片。');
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
  public async getPixelsForAnalysis(source: ImageSource, mode: 'full' | 'edge-weighted'): Promise<RGBPixel[]> {
    // 单次解码得到整图像素数据
    const imageData = await this.decodeToImageData(source);
    try {
      // 复用统一采样逻辑：mode 为 'edge-weighted' 时启用加权采样
      return this.samplePixels(imageData, mode === 'edge-weighted');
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
  public async analyzeImage(imageSource: ImageSource): Promise<{ dominantColor: RGB; weightedThemeColor: RGB; edgeColors: EdgeColors }> {
    // 单次解码得到整图像素数据
    const imageData = await this.decodeToImageData(imageSource);
    try {
      // 1. 全局主色：全局非加权采样 + kMeans(5) 取最大簇质心
      const fullPixels = this.samplePixels(imageData, false);
      const fullClusters = this.kMeansClustering(fullPixels, 5);
      const dominantColor = this.getDominantColorFromClusters(fullClusters);

      // 2. 边缘加权主色：全局加权采样 + kMeans(5) 取最大簇质心
      const weightedPixels = this.samplePixels(imageData, true);
      const weightedClusters = this.kMeansClustering(weightedPixels, 5);
      const weightedThemeColor = this.getDominantColorFromClusters(weightedClusters);

      // 3. 四边缘色：对整图 data 按 top/bottom/left/right 四个区域切片采样，
      //    每个区域 kMeans(3) 取最大簇质心
      const { edgeWidth } = this.options;
      const width = imageData.width;
      const height = imageData.height;
      const edgeColors: EdgeColors = {
        top: this.getDominantColorFromClusters(this.kMeansClustering(
          this.sampleEdgeRegion(imageData, 0, 0, width, Math.min(edgeWidth, height), 'top'), 3
        )),
        bottom: this.getDominantColorFromClusters(this.kMeansClustering(
          this.sampleEdgeRegion(imageData, 0, Math.max(0, height - edgeWidth), width, height - Math.max(0, height - edgeWidth), 'bottom'), 3
        )),
        left: this.getDominantColorFromClusters(this.kMeansClustering(
          this.sampleEdgeRegion(imageData, 0, 0, Math.min(edgeWidth, width), height, 'left'), 3
        )),
        right: this.getDominantColorFromClusters(this.kMeansClustering(
          this.sampleEdgeRegion(imageData, Math.max(0, width - edgeWidth), 0, width - Math.max(0, width - edgeWidth), height, 'right'), 3
        )),
      };

      return { dominantColor, weightedThemeColor, edgeColors };
    } finally {
      this.clearCanvas();
    }
  }

  public static rgbToHsl = rgbToHsl;
}

export { AutoTintura, ImageColorExtractor };
export * from './types';

/**
 * @example
 * // 渐变模式示例
 * import { AutoTintura, ImageColorExtractor, type GradientDirection } from 'autoTintura';
 *
 * async function generateGradientBackground() {
 *   const extractor = new ImageColorExtractor({ edgeWidth: 15 });
 *   const edgeColors = await extractor.extractEdgeColors('https://example.com/image.jpg');
 *
 *   const tintura = new AutoTintura({ colorFormat: 'hex' });
 *   const gradientResult = tintura.generateGradient(edgeColors, 'vertical');
 *
 *   console.log('CSS Gradient:', gradientResult.cssValue);
 *   // 输出: linear-gradient(to bottom, rgb(100,150,200), rgb(50,75,100))
 *
 *   document.body.style.background = gradientResult.cssValue;
 * }
 *
 * @example
 * // 纯色模式示例
 * import { AutoTintura, ImageColorExtractor, type BrightnessPreference, type ColorSystemPreference } from 'autoTintura';
 *
 * async function generateSolidBackground() {
 *   const extractor = new ImageColorExtractor();
 *   const dominantColor = await extractor.extractDominantColor('https://example.com/photo.jpg');
 *
 *   const tintura = new AutoTintura();
 *   const solidResult = tintura.generateSolidBackground(dominantColor, {
 *     harmonyType: 'complementary',
 *     minContrast: 4.5,
 *     maxContrast: 8,
 *     brightnessPreference: [20, 40], // 限制亮度在 20% - 40% 之间
 *     colorSystemPreference: {
 *       temperature: 'cool',
 *       preserveOriginal: false
 *     } as ColorSystemPreference
 *   });
 *
 *   console.log('Background Color:', solidResult.cssValue);
 *   console.log('Contrast Ratio:', solidResult.contrastWithImage);
 *   // 输出: Background Color: rgb(30, 60, 90)
 *   // 输出: Contrast Ratio: 5.2
 *
 *   document.body.style.background = solidResult.cssValue;
 * }
 *
 * @example
 * // 浏览器兼容性检查
 * import { AutoTintura } from 'autoTintura';
 *
 * function checkBrowserSupport() {
 *   const result = AutoTintura.checkBrowserSupport();
 *
 *   if (result.supported) {
 *     console.log('Browser fully supported!');
 *   } else {
 *     console.error('Errors:', result.errors);
 *   }
 *
 *   console.log('Browser:', result.compatibility.browserName);
 *   console.log('OS:', result.compatibility.os);
 *   console.log('Canvas Supported:', result.compatibility.canvasSupported);
 *   console.log('Warnings:', result.warnings);
 * }
 *
 * @example
 * // 工具函数使用
 * import { AutoTintura } from 'autoTintura';
 *
 * function useUtilityFunctions() {
 *   const hex = AutoTintura.rgbToHex(255, 128, 0);
 *   console.log('Hex:', hex); // 输出: #ff8000
 *
 *   const hsl = AutoTintura.rgbToHsl(255, 128, 0);
 *   console.log('HSL:', hsl); // 输出: { h: 30, s: 100, l: 50 }
 *
 *   const temperature = AutoTintura.classifyColorTemperature({ r: 255, g: 100, b: 50 });
 *   console.log('Temperature:', temperature); // 输出: warm
 *
 *   const adjusted = AutoTintura.adjustToColorSystem(
 *     { r: 100, g: 150, b: 200 },
 *     { temperature: 'warm', preserveOriginal: false }
 *   );
 *   console.log('Adjusted Color:', adjusted);
 * }
 */

export default AutoTintura;
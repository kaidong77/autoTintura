import { RGB, HSL, BackgroundColorResult, TinturaOptions, AutoTinturaInstance, ImageSource, EdgeColors, ImageColorExtractorOptions, SolidColorResult, GenerateSolidBackgroundOptions, GradientDirection, GradientResult, BrowserSupportResult, ColorTemperature, ColorSystemPreference, SmartBackgroundOptions, SmartBackgroundResult } from './types';

declare function rgbToHex(r: number, g: number, b: number): string;
declare function rgbToHsl(r: number, g: number, b: number): HSL;
declare function classifyColorTemperature(color: RGB): ColorTemperature;
declare function adjustToColorSystem(color: RGB, preference: ColorSystemPreference): RGB;
declare class AutoTintura implements AutoTinturaInstance {
    private options;
    constructor(options?: TinturaOptions);
    analyze(imageSource: ImageSource): Promise<BackgroundColorResult>;
    /**
     * 快捷分析图片并返回推荐的背景色（主色、纯色背景与边缘背景）
     * 内部使用单个 ImageColorExtractor 一次性解码图片，完成全局主色、
     * 边缘加权主题色与四边缘色的分析，避免对同一图片重复加载解码。
     * @param imageSource 图片资源（URL 字符串 / HTMLImageElement / HTMLCanvasElement / ImageData）
     * @param options 分析与生成选项，参考 SmartBackgroundOptions
     * @returns 分析结果：包含全局主色信息、推荐纯色背景、可选的边缘背景（渐变或纯色）
     * @throws 图片加载失败、跨域导致 Canvas 被污染（Tainted Canvas）时抛出错误
     */
    getSmartBackground(imageSource: ImageSource, options?: SmartBackgroundOptions): Promise<SmartBackgroundResult>;
    setOptions(options: TinturaOptions): void;
    getOptions(): TinturaOptions;
    extractDominantColor(imageSource: ImageSource): Promise<RGB>;
    generateSolidBackground(dominantColor: RGB, options?: GenerateSolidBackgroundOptions): SolidColorResult;
    generateGradient(edgeColors: EdgeColors, direction?: GradientDirection, colorSystemPreference?: ColorSystemPreference): GradientResult;
    static rgbToHex: typeof rgbToHex;
    static rgbToHsl: typeof rgbToHsl;
    static classifyColorTemperature: typeof classifyColorTemperature;
    static adjustToColorSystem: typeof adjustToColorSystem;
    static checkBrowserSupport(): BrowserSupportResult;
}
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
    weight?: number;
}
declare class ImageColorExtractor {
    private options;
    private canvas;
    private ctx;
    private imageWidth;
    private imageHeight;
    /**
     * 构造图像颜色提取器
     * 注意：构造时不会立即创建 canvas，而是在首次使用时通过 ensureCanvas 延迟创建，
     * 从而避免在 SSR/Node 等无 DOM 环境下构造即报错。
     * @param options 提取器配置，参考 ImageColorExtractorOptions
     */
    constructor(options?: ImageColorExtractorOptions & {
        clearCanvasAfterUse?: boolean;
    });
    /**
     * 确保内部 canvas 与 2D 上下文已创建（延迟初始化）
     * 所有使用 this.ctx / this.canvas 的方法在访问前都应调用本方法。
     * @throws 当运行环境无 DOM（document 未定义，如 SSR/Node）时抛出友好错误
     */
    private ensureCanvas;
    /**
     * 将图片资源统一解析为可绘制的 HTMLImageElement 或 ImageData
     * 增加了跨环境（SSR/Node）兜底判断：当全局构造器（HTMLImageElement 等）不可用时，
     * 通过 tagName / 属性存在性等方式识别资源类型。
     * @param source 图片资源（URL 字符串 / HTMLImageElement / HTMLCanvasElement / ImageData）
     * @returns 可绘制到 canvas 的图片对象或 ImageData 像素数据
     * @throws 不支持的资源类型或无法获取 canvas 上下文时抛出错误
     */
    private loadImage;
    private loadImageFromURL;
    /**
     * 计算图片缩放比例
     * 规则：scale = min(1, maxProcessingSize/长边, sqrt(MAX_PIXELS/(宽*高)))，
     * 保证缩放后长边不超过 maxProcessingSize 且总像素数不超过 MAX_PIXELS。
     * @param srcWidth 源图片宽度
     * @param srcHeight 源图片高度
     * @returns 缩放比例 (0-1)，小于 1 表示需要缩小，等于 1 表示无需缩放
     */
    private calculateScale;
    /**
     * 将图片绘制到内部 canvas 上（绘制前按需缩放）
     * 当源图片长边超过 maxProcessingSize 或总像素超过 MAX_PIXELS 时，
     * 会等比例缩放后再绘制，同时更新 this.imageWidth / this.imageHeight 为缩放后尺寸。
     * @param source 待绘制的图片元素或像素数据
     * @throws canvas 2D 上下文不可用、运行环境无 DOM 时抛出错误
     */
    private drawImageToCanvas;
    /**
     * 清理内部 canvas，释放内存（仅在 clearCanvasAfterUse 开启时执行）
     * @throws 运行环境无 DOM 时抛出友好错误
     */
    private clearCanvas;
    /**
     * 计算采样点权重
     * @param distance 距离边缘的距离
     * @returns 权重值 (0-1)
     */
    private calculateWeight;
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
    private sampleEdgeRegion;
    /**
     * 采样边缘像素，仅读取必要区域并应用加权采样
     * @param edge 边缘类型（top / bottom / left / right）
     * @returns 加权后的像素列表
     * @throws canvas 2D 上下文不可用、运行环境无 DOM 时抛出错误
     */
    private sampleEdgePixels;
    private kMeansClustering;
    /**
     * 初始化聚类中心（使用 K-Means++ 思想）
     * @param pixels 像素列表
     * @param k 聚类数量
     * @returns 初始质心列表
     */
    private initializeCentroids;
    /**
     * 计算两个颜色的平方欧氏距离（RGB 空间）
     * 使用 x*x 代替 Math.pow(x, 2)，避免函数调用开销，性能更优。
     * @param c1 第一个颜色
     * @param c2 第二个颜色
     * @returns 平方距离值（比较大小时无需开方）
     */
    private colorDistance;
    /**
     * 计算聚类质心，支持权重累加
     * @param pixels 属于该簇的像素列表
     * @returns 新的质心
     */
    private calculateCentroid;
    private getDominantColorFromClusters;
    /**
     * 提取边缘加权后的主题色
     * 该颜色比全局主色更倾向于边缘，适合作为背景色的生成基准
     * @param imageSource 图片资源
     * @returns 边缘加权主题色 RGB 值
     * @throws 图片加载失败、跨域污染 canvas 时抛出错误
     */
    extractThemeColorWithEdgeWeight(imageSource: ImageSource): Promise<RGB>;
    /**
     * 提取图片四边缘的主色（top / bottom / left / right）
     * 内部单次解码图片后，按四个边缘区域采样（保留原 sampleEdgePixels 的
     * canvas 区域读取与加权逻辑），每个区域使用 3 个聚类中心取最大簇质心。
     * @param imageSource 图片资源
     * @returns 四个边缘的主色 RGB 值
     * @throws 图片加载失败、跨域污染 canvas 时抛出错误
     */
    extractEdgeColors(imageSource: ImageSource): Promise<EdgeColors>;
    /**
     * 提取图片全局主色（K-Means 聚类最大簇质心）
     * @param imageSource 图片资源
     * @returns 全局主色 RGB 值
     * @throws 图片加载失败、跨域污染 canvas 时抛出错误
     */
    extractDominantColor(imageSource: ImageSource): Promise<RGB>;
    /**
     * 统一的全图像素采样方法（合并原 sampleAllPixels 与 sampleWeightedAllPixels）
     * 遍历像素时过滤透明像素与极端黑白色；weighted 为 true 时计算到最近边缘的
     * 距离并应用权重函数保存 weight，否则不保存 weight。
     * @param imageData 整图像素数据（使用其自身 width/height，缩放后应与实例记录一致）
     * @param weighted 是否进行边缘距离加权采样
     * @returns 采样后的像素列表
     */
    private samplePixels;
    /**
     * 解码图片为 ImageData 像素数据（单次加载与绘制）
     * 内部流程：loadImage → drawImageToCanvas（含缩放与像素上限保护）→ getImageData，
     * 并同步更新 this.imageWidth / this.imageHeight（drawImageToCanvas 已更新）。
     * @param source 图片资源
     * @returns 整图的像素数据
     * @throws 运行环境无 DOM、图片加载失败、跨域污染 canvas（Tainted Canvas）时抛出友好错误
     */
    private decodeToImageData;
    /**
     * 获取图片像素数据用于外部分析
     * 内部单次解码图片后基于统一采样逻辑直接采样，不重复走 drawImageToCanvas。
     * @param source 图片资源
     * @param mode 采样模式：'full' 表示全局非加权采样，'edge-weighted' 表示边缘距离加权采样
     * @returns 采样后的像素列表（加权模式带 weight 属性）
     * @throws 图片加载失败、跨域污染 canvas 时抛出错误
     */
    getPixelsForAnalysis(source: ImageSource, mode: 'full' | 'edge-weighted'): Promise<RGBPixel[]>;
    /**
     * 单次解码并完成全部颜色分析（全局主色 / 边缘加权主题色 / 四边缘色）
     * 基于同一份像素数据分别计算，避免对同一图片重复加载解码。
     * @param imageSource 图片资源
     * @returns 分析结果：全局主色、边缘加权主题色与四边缘色
     * @throws 图片加载失败、跨域污染 canvas 时抛出错误
     */
    analyzeImage(imageSource: ImageSource): Promise<{
        dominantColor: RGB;
        weightedThemeColor: RGB;
        edgeColors: EdgeColors;
    }>;
    static rgbToHsl: typeof rgbToHsl;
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
//# sourceMappingURL=index.d.ts.map
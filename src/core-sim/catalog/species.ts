import type { HazardTag, Phase, SpeciesSpec, SolidMorphology } from '../types'
import { ATOMIC_MASS } from './elements'
import { LEGACY_SPECIES } from './legacySnapshot'

/** SpeciesSpec with optional formal charge (for plugin charge-conservation checks). */
export type CoreSpeciesSpec = SpeciesSpec & { charge?: number }

/** Chinese character -> toneless pinyin syllable. Covers every character used in catalog names. */
export const PINYIN_TABLE: Record<string, string> = {
  氢: 'qing', 氦: 'hai', 锂: 'li', 铍: 'pi', 硼: 'peng', 碳: 'tan', 氮: 'dan', 氧: 'yang', 氟: 'fu',
  氖: 'nai', 钠: 'na', 镁: 'mei', 铝: 'lv', 硅: 'gui', 磷: 'lin', 硫: 'liu', 氯: 'lv', 氩: 'ya',
  钾: 'jia', 钙: 'gai', 钪: 'kang', 钛: 'tai', 钒: 'fan', 铬: 'ge', 锰: 'meng', 铁: 'tie', 钴: 'gu',
  镍: 'nie', 铜: 'tong', 锌: 'xin', 镓: 'jia', 锗: 'zhe', 砷: 'shen', 硒: 'xi', 溴: 'xiu', 氪: 'ke',
  铷: 'ru', 锶: 'si', 钇: 'yi', 锆: 'gao', 铌: 'ni', 钼: 'mu', 锝: 'de', 钌: 'liao', 铑: 'lao',
  钯: 'ba', 银: 'yin', 镉: 'ge', 铟: 'yin', 锡: 'xi', 锑: 'ti', 碲: 'di', 碘: 'dian', 氙: 'xian',
  铯: 'se', 钡: 'bei', 镧: 'lan', 铈: 'shi', 镨: 'pu', 钕: 'nv', 钷: 'po', 钐: 'shan', 铕: 'you',
  钆: 'ga', 铽: 'te', 镝: 'di', 钬: 'huo', 铒: 'er', 铥: 'diu', 镱: 'yi', 镥: 'lu', 铪: 'ha',
  钽: 'tan', 钨: 'wu', 铼: 'lai', 锇: 'e', 铱: 'yi', 铂: 'bo', 金: 'jin', 汞: 'gong', 铊: 'ta',
  铅: 'qian', 铋: 'bi', 钋: 'po', 砹: 'ai', 氡: 'dong', 钫: 'fang', 镭: 'lei', 锕: 'a', 钍: 'tu',
  镤: 'pu', 铀: 'you', 蒸: 'zheng', 馏: 'liu', 水: 'shui', 过: 'guo', 化: 'hua', 溶: 'rong', 液: 'ye',
  稀: 'xi', 盐: 'yan', 酸: 'suan', 硝: 'xiao', 亚: 'ya', 次: 'ci', 胶: 'jiao', 浓: 'nong', 澄: 'cheng',
  清: 'qing', 石: 'shi', 灰: 'hui', 氨: 'an', 高: 'gao', 偏: 'pian', 代: 'dai', 氰: 'qing', 重: 'zhong',
  铵: 'an', 新: 'xin', 制: 'zhi', 臭: 'chou', 粉: 'fen', 粒: 'li', 片: 'pian', 条: 'tiao', 木: 'mu',
  炭: 'tan', 红: 'hong', 气: 'qi', 二: 'er', 一: 'yi', 四: 'si', 三: 'san', 五: 'wu', 碱: 'jian',
  式: 'shi', 黄: 'huang', 矿: 'kuang', 晶: 'jing', 体: 'ti', 无: 'wu', 末: 'mo', 固: 'gu', 熟: 'shu',
  合: 'he', 十: 'shi', 物: 'wu', 连: 'lian', 虚: 'xu', 拟: 'ni', 样: 'yang', 品: 'pin', 块: 'kuai',
  乙: 'yi', 烯: 'xi', 炔: 'que', 苯: 'ben', 甲: 'jia', 烷: 'wan', 己: 'ji', 醇: 'chun', 醛: 'quan',
  酯: 'zhi', 酚: 'fen', 丙: 'bing', 酮: 'tong', 葡: 'pu', 萄: 'tao', 糖: 'tang', 蔗: 'zhe', 淀: 'dian',
  蛋: 'dan', 白: 'bai', 质: 'zhi', 油: 'you', 脂: 'zhi', 饱: 'bao', 性: 'xing', 的: 'de', 等: 'deng',
  胺: 'an', 羧: 'suo', 醚: 'mi', 酐: 'gan', 甘: 'gan', 硬: 'ying', 皂: 'zao', 指: 'zhi', 示: 'shi',
  剂: 'ji', 试: 'shi', 变: 'bian', 色: 'se', 橙: 'cheng', 酞: 'tai', 蕊: 'rui', 广: 'guang', 泛: 'fan',
  紫: 'zi', 蓝: 'lan', 绿: 'lv', 浅: 'qian', 深: 'shen', 褐: 'he', 黑: 'hei', 棕: 'zong', 暗: 'an',
  亮: 'liang', 沉: 'chen', 冷: 'leng', 却: 'que', 沸: 'fei', 腾: 'teng', 干: 'gan', 残: 'can', 留: 'liu',
  析: 'xi', 出: 'chu', 入: 'ru', 飞: 'fei', 溅: 'jian', 安: 'an', 全: 'quan', 释: 'shi', 放: 'fang',
  热: 're', 量: 'liang', 分: 'fen', 子: 'zi', 结: 'jie', 丁: 'ding', 戊: 'wu', 辛: 'xin', 壬: 'ren',
  癸: 'gui', 烃: 'ting', 卤: 'lu', 羟: 'qiang', 基: 'ji', 羰: 'tang', 酰: 'xian', 环: 'huan', 链: 'lian',
  芳: 'fang', 香: 'xiang', 肪: 'fang', 软: 'ruan', 酒: 'jiu', 精: 'jing', 醋: 'cu', 冰: 'bing', 福: 'fu',
  尔: 'er', 马: 'ma', 林: 'lin', 蚁: 'yi', 右: 'you', 旋: 'xuan', 血: 'xue', 砂: 'sha', 发: 'fa',
  烟: 'yan', 托: 'tuo', 伦: 'lun', 悬: 'xuan', 浊: 'zhuo', 滴: 'di', 定: 'ding', 终: 'zhong', 点: 'dian',
  突: 'tu', 跃: 'yue', 缓: 'huan', 冲: 'chong', 电: 'dian', 解: 'jie', 降: 'jiang', 波: 'bo', 长: 'chang',
  外: 'wai', 线: 'xian', 吸: 'xi', 收: 'shou', 光: 'guang', 谱: 'pu', 移: 'yi', 层: 'ceng', 汽: 'qi',
  回: 'hui', 凝: 'ning', 管: 'guan', 纯: 'chun', 小: 'xiao', 苏: 'su', 打: 'da', 根: 'gen', 离: 'li',
  乳: 'ru', 丝: 'si', 土: 'tu', 泥: 'ni', 浆: 'jiang', 应: 'ying', 催: 'cui', 围: 'wei', 成: 'cheng',
  反: 'fan', 素: 'su', 单: 'dan', 萤: 'ying', 膏: 'gao', 钉: 'ding', 餐: 'can', 沼: 'zhao', 天: 'tian',
  然: 'ran', 正: 'zheng', 苦: 'ku', 杏: 'xing', 仁: 'ren', 果: 'guo', 左: 'zuo', 可: 'ke', 包: 'bao',
  植: 'zhi', 动: 'dong', 八: 'ba', 肥: 'fei', 有: 'you', 效: 'xiao', 息: 'xi', 六: 'liu', 络: 'luo',
  对: 'dui', 梯: 'ti', 恩: 'en', 仿: 'fang', 草: 'cao', 双: 'shuang', 酵: 'jiao', 母: 'mu',
}
const PINYIN = PINYIN_TABLE

function calcMolarMass(formula: string): number {
  const clean = formula.split(':')[0]
  let total = 0
  for (const part of clean.split('·')) {
    const prefixMatch = part.match(/^(\d+)/)
    const prefix = prefixMatch ? Number(prefixMatch[1]) : 1
    const body = prefixMatch ? part.slice(prefixMatch[1].length) : part
    const parseGroup = (s: string, start: number): [number, number] => {
      let sum = 0
      let i = start
      while (i < s.length) {
        const ch = s[i]
        if (ch === '(') {
          const [inner, next] = parseGroup(s, i + 1)
          i = next
          let digits = ''
          while (i < s.length && s[i] >= '0' && s[i] <= '9') digits += s[i++]
          sum += inner * (digits ? Number(digits) : 1)
        } else if (ch === ')') {
          return [sum, i + 1]
        } else if (ch >= 'A' && ch <= 'Z') {
          let sym = ch
          i++
          if (i < s.length && s[i] >= 'a' && s[i] <= 'z') sym += s[i++]
          let digits = ''
          while (i < s.length && s[i] >= '0' && s[i] <= '9') digits += s[i++]
          sum += (ATOMIC_MASS[sym] ?? 0) * (digits ? Number(digits) : 1)
        } else {
          i++
        }
      }
      return [sum, i]
    }
    total += parseGroup(body, 0)[0] * prefix
  }
  return total
}

export function toPinyin(text: string): string {
  let out = ''
  for (const ch of Array.from(text)) {
    const syl = PINYIN[ch]
    if (syl) out += syl
    else if (/[A-Za-z0-9]/.test(ch)) out += ch.toLowerCase()
  }
  return out
}

export function toPinyinInitials(text: string): string {
  let out = ''
  for (const ch of Array.from(text)) {
    const syl = PINYIN[ch]
    if (syl) out += syl[0]
  }
  return out
}

/** Format a chemical formula with unicode subscripts; hydrate coefficients (e.g. ·10H2O) stay ASCII. */
export function formatChemicalFormula(formula: string): string {
  let out = ''
  let inHydrateCoefficient = false
  for (let i = 0; i < formula.length; i++) {
    const ch = formula[i]
    if (ch === '·') {
      out += ch
      inHydrateCoefficient = true
      continue
    }
    if (inHydrateCoefficient) {
      if (ch >= '0' && ch <= '9') {
        out += ch
        continue
      }
      inHydrateCoefficient = false
    }
    out += ch >= '0' && ch <= '9' ? '₀₁₂₃₄₅₆₇₈₉'[+ch] : ch
  }
  return out
}

export interface SpeciesSearchOptions {
  ion?: string
  group?: string
  stage?: '初中' | '高中必修' | '高中选修'
  limit?: number
}

interface RawExtra {
  id: string
  name: string
  formula?: string
  elementFormula?: string
  phase: Phase
  group?: string
  molarMass?: number
  density?: number
  boilingPoint?: number
  meltingPoint?: number
  waterMiscible?: boolean
  colorHex?: string
  molarAbsorptivity?: number
  pKa?: number[]
  pKb?: number[]
  ions?: Record<string, number>
  lightSensitive?: boolean
  hazardTags?: HazardTag[]
  defaultConcentrationM?: number
  solubility25M?: number
  dissolutionHeatKJPerMol?: number
  partitionKD?: number
  stages?: SpeciesSpec['stages']
  functionalGroups?: string[]
  aliases?: string[]
  solidMorphology?: SolidMorphology
  vaporPressure25?: number
}

const ORGANIC_CORE_IDS = [
  'CH4', 'C2H4', 'C2H2', 'C6H6', 'C7H8', 'C6H14', 'CCl4', 'C2H5Br', 'C2H5OH', 'CH3CHO', 'CH3COOH',
  'CH3COOC2H5', 'C6H5OH', 'HCHO', 'CH3COCH3', 'C6H12O6', 'C12H22O11', 'starch', 'protein', 'oil',
  'Ag(NH3)2OH', 'Cu(OH)2', 'Na2CO3', 'I2:aq', 'HNO3:conc', 'KMnO4', 'Br2:CCl4', 'I2:CCl4',
  'C2H6', 'CH3OH', 'HCOOH', 'C6H5COOH', 'C6H5NH2', 'C6H5NO2', 'C6H5Br', 'C2H5Cl', 'C2H5OC2H5',
  'HOCH2CH2OH', 'C3H5(OH)3', 'C6H12', 'C6H5CH=CH2', 'CHCl3', 'CH2Cl2', 'CH3Cl',
] as const

/** Additional species: core organic compounds, reagents and organic-synthesis intermediates. */
const EXTRA_SPECIES: RawExtra[] = [
  { id: 'CH4', name: '甲烷', phase: 'g', group: '有机物', molarMass: 16.04, boilingPoint: -161.5, waterMiscible: false, colorHex: '#ffffff', hazardTags: ['flammable'], stages: ['初中', '高中必修'], functionalGroups: ['烷烃'], aliases: ['沼气', '天然气'] },
  { id: 'C2H6', name: '乙烷', phase: 'g', group: '有机物', molarMass: 30.07, boilingPoint: -88.6, waterMiscible: false, colorHex: '#ffffff', hazardTags: ['flammable'], stages: ['高中必修'], functionalGroups: ['烷烃'] },
  { id: 'C2H4', name: '乙烯', phase: 'g', group: '有机物', molarMass: 28.05, boilingPoint: -103.7, waterMiscible: false, colorHex: '#ffffff', hazardTags: ['flammable'], stages: ['高中必修', '高中选修'], functionalGroups: ['烯烃', '碳碳双键'], aliases: ['乙烯气体'] },
  { id: 'C2H2', name: '乙炔', phase: 'g', group: '有机物', molarMass: 26.04, boilingPoint: -84.0, waterMiscible: false, colorHex: '#ffffff', hazardTags: ['flammable'], stages: ['高中必修', '高中选修'], functionalGroups: ['炔烃', '碳碳三键'], aliases: ['电石气'] },
  { id: 'C6H6', name: '苯', phase: 'l', group: '有机物', molarMass: 78.11, density: 0.879, boilingPoint: 80.1, meltingPoint: 5.5, waterMiscible: false, colorHex: '#f7f7f7', vaporPressure25: 12.7, hazardTags: ['flammable', 'toxic-gas'], stages: ['高中必修', '高中选修'], functionalGroups: ['芳香烃', '苯环'], aliases: ['纯苯'], solubility25M: 0.022, defaultConcentrationM: 11.2 },
  { id: 'C7H8', name: '甲苯', phase: 'l', group: '有机物', molarMass: 92.14, density: 0.867, boilingPoint: 110.6, waterMiscible: false, colorHex: '#f7f7f7', hazardTags: ['flammable'], stages: ['高中选修'], functionalGroups: ['芳香烃', '苯环'], aliases: ['甲基苯'], solubility25M: 0.005, defaultConcentrationM: 9.4 },
  { id: 'C6H14', name: '正己烷', phase: 'l', group: '有机物', molarMass: 86.18, density: 0.659, boilingPoint: 68.7, waterMiscible: false, colorHex: '#ffffff', hazardTags: ['flammable'], stages: ['高中选修'], functionalGroups: ['烷烃'], aliases: ['己烷'], solubility25M: 0.0002, defaultConcentrationM: 7.6 },
  { id: 'CCl4', name: '四氯化碳', phase: 'l', group: '有机物', molarMass: 153.82, density: 1.594, boilingPoint: 76.8, waterMiscible: false, colorHex: '#ffffff', hazardTags: ['toxic-gas'], stages: ['高中必修', '高中选修'], functionalGroups: ['卤代烃'], aliases: ['四氯甲烷'], solubility25M: 0.008, defaultConcentrationM: 10.4 },
  { id: 'C2H5Br', name: '溴乙烷', phase: 'l', group: '有机物', molarMass: 108.97, density: 1.46, boilingPoint: 38.4, waterMiscible: false, colorHex: '#ffffff', stages: ['高中选修'], functionalGroups: ['卤代烃'], aliases: ['溴代乙烷'], solubility25M: 0.08, defaultConcentrationM: 13.4 },
  { id: 'C2H5Cl', name: '氯乙烷', phase: 'l', group: '有机物', molarMass: 64.51, density: 0.902, boilingPoint: 12.3, waterMiscible: false, colorHex: '#ffffff', hazardTags: ['flammable'], stages: ['高中选修'], functionalGroups: ['卤代烃'], aliases: ['氯代乙烷'], defaultConcentrationM: 14.0 },
  { id: 'C2H5OH', name: '乙醇', phase: 'l', group: '有机物', molarMass: 46.07, density: 0.789, boilingPoint: 78.3, meltingPoint: -114.1, waterMiscible: true, colorHex: '#ffffff', pKa: [16], hazardTags: ['flammable'], stages: ['初中', '高中必修', '高中选修'], functionalGroups: ['醇', '羟基'], aliases: ['酒精', '无水乙醇'], defaultConcentrationM: 17.1 },
  { id: 'CH3OH', name: '甲醇', phase: 'l', group: '有机物', molarMass: 32.04, density: 0.792, boilingPoint: 64.7, waterMiscible: true, colorHex: '#ffffff', pKa: [15.5], hazardTags: ['flammable', 'toxic-gas'], stages: ['高中必修'], functionalGroups: ['醇', '羟基'], aliases: ['木精', '木醇'], defaultConcentrationM: 24.7 },
  { id: 'CH3CHO', name: '乙醛', phase: 'l', group: '有机物', molarMass: 44.05, density: 0.788, boilingPoint: 20.2, waterMiscible: true, colorHex: '#ffffff', hazardTags: ['flammable'], stages: ['高中选修'], functionalGroups: ['醛', '羰基'], aliases: ['醋醛'], defaultConcentrationM: 17.9 },
  { id: 'HCHO', name: '甲醛', phase: 'g', group: '有机物', molarMass: 30.03, boilingPoint: -19.5, waterMiscible: true, colorHex: '#ffffff', hazardTags: ['toxic-gas', 'flammable'], stages: ['高中选修'], functionalGroups: ['醛', '羰基'], aliases: ['蚁醛', '福尔马林'] },
  { id: 'CH3COOH', name: '乙酸', phase: 'l', group: '有机物', molarMass: 60.05, density: 1.049, boilingPoint: 118.1, meltingPoint: 16.6, waterMiscible: true, colorHex: '#ffffff', pKa: [4.76], hazardTags: ['corrosive', 'flammable'], stages: ['初中', '高中必修', '高中选修'], functionalGroups: ['羧酸', '羧基'], aliases: ['醋酸', '冰醋酸'], ions: { 'H+': 1, 'CH3COO-': 1 }, defaultConcentrationM: 17.4 },
  { id: 'HCOOH', name: '甲酸', phase: 'l', group: '有机物', molarMass: 46.03, density: 1.22, boilingPoint: 100.8, waterMiscible: true, colorHex: '#ffffff', pKa: [3.75], hazardTags: ['corrosive', 'flammable'], stages: ['高中选修'], functionalGroups: ['羧酸', '羧基'], aliases: ['蚁酸'], ions: { 'H+': 1, 'HCOO-': 1 }, defaultConcentrationM: 24.4 },
  { id: 'CH3COOC2H5', name: '乙酸乙酯', phase: 'l', group: '有机物', molarMass: 88.11, density: 0.902, boilingPoint: 77.1, waterMiscible: false, colorHex: '#ffffff', stages: ['高中必修', '高中选修'], functionalGroups: ['酯', '酯基'], aliases: ['醋酸乙酯'], solubility25M: 0.9, defaultConcentrationM: 10.2 },
  { id: 'CH3COOCH3', name: '乙酸甲酯', phase: 'l', group: '有机物', molarMass: 74.08, density: 0.932, boilingPoint: 56.9, waterMiscible: false, colorHex: '#ffffff', stages: ['高中选修'], functionalGroups: ['酯', '酯基'], defaultConcentrationM: 12.6 },
  { id: 'C6H5OH', name: '苯酚', phase: 's', group: '有机物', molarMass: 94.11, density: 1.07, boilingPoint: 181.7, meltingPoint: 40.5, waterMiscible: false, colorHex: '#f2e9e9', pKa: [9.95], solidMorphology: 'crystal', hazardTags: ['toxic-gas', 'corrosive'], stages: ['高中选修'], functionalGroups: ['酚', '羟基', '苯环'], aliases: ['石炭酸', '羟基苯'], ions: { 'H+': 1, 'C6H5O-': 1 }, solubility25M: 0.88 },
  { id: 'CH3COCH3', name: '丙酮', phase: 'l', group: '有机物', molarMass: 58.08, density: 0.784, boilingPoint: 56.1, waterMiscible: true, colorHex: '#ffffff', hazardTags: ['flammable'], stages: ['高中必修', '高中选修'], functionalGroups: ['酮', '羰基'], aliases: ['二甲基酮'], defaultConcentrationM: 13.6 },
  { id: 'C6H5CHO', name: '苯甲醛', phase: 'l', group: '有机物', molarMass: 106.12, density: 1.044, boilingPoint: 178.1, waterMiscible: false, colorHex: '#fff6e8', stages: ['高中选修'], functionalGroups: ['醛', '羰基', '苯环'], aliases: ['苦杏仁油'], solubility25M: 0.04, defaultConcentrationM: 9.8 },
  { id: 'C6H12O6', name: '葡萄糖', phase: 's', group: '有机物', molarMass: 180.16, density: 1.54, meltingPoint: 146, waterMiscible: false, colorHex: '#ffffff', solidMorphology: 'crystal', stages: ['高中必修', '高中选修'], functionalGroups: ['糖', '多羟基醛', '醛', '羟基'], aliases: ['右旋糖', '血糖'], solubility25M: 3.3, dissolutionHeatKJPerMol: 11.0 },
  { id: 'C6H12O6:fructose', name: '果糖', phase: 's', group: '有机物', molarMass: 180.16, density: 1.6, meltingPoint: 103, waterMiscible: false, colorHex: '#ffffff', solidMorphology: 'crystal', stages: ['高中选修'], functionalGroups: ['糖', '多羟基酮', '酮', '羟基'], aliases: ['左旋糖'], solubility25M: 5.0 },
  { id: 'C12H22O11', name: '蔗糖', phase: 's', group: '有机物', molarMass: 342.3, density: 1.587, meltingPoint: 186, waterMiscible: false, colorHex: '#ffffff', solidMorphology: 'crystal', stages: ['高中必修', '高中选修'], functionalGroups: ['糖', '二糖', '羟基'], aliases: ['白糖', '砂糖', '红糖'], solubility25M: 2.0, dissolutionHeatKJPerMol: 5.4 },
  { id: 'starch', name: '淀粉', formula: '(C₆H₁₀O₅)ₙ', elementFormula: 'C6H10O5', phase: 's', group: '有机物', molarMass: 162.14, density: 1.5, waterMiscible: false, colorHex: '#ffffff', solidMorphology: 'powder', stages: ['初中', '高中必修', '高中选修'], functionalGroups: ['糖', '多糖'], aliases: ['可溶性淀粉', '淀粉溶液', '(C6H10O5)n'] },
  { id: 'starch-I2', name: '淀粉-碘包合物', formula: '(C₆H₁₀O₅)ₙ·I₂', elementFormula: 'C6H10O5I2', phase: 'aq', group: '有机物', molarMass: 415.9, density: 1.0, waterMiscible: true, colorHex: '#27408b', molarAbsorptivity: 1200, stages: ['高中必修'], functionalGroups: ['糖'], aliases: ['蓝色淀粉碘溶液'] },
  { id: 'protein', name: '蛋白质', formula: 'C₆₃H₁₀₂N₁₈O₂₁S₂', elementFormula: 'C63H102N18O21S2', phase: 's', group: '有机物', molarMass: 10000, density: 1.35, waterMiscible: false, colorHex: '#f6f1e7', solidMorphology: 'floc', stages: ['高中必修', '高中选修'], functionalGroups: ['蛋白质', '肽键', '氨基', '羧基'], aliases: ['蛋白', '蛋白质溶液'] },
  { id: 'oil', name: '油脂', formula: 'C₅₇H₁₁₀O₆', elementFormula: 'C57H110O6', phase: 'l', group: '有机物', molarMass: 891.5, density: 0.9, boilingPoint: 320, waterMiscible: false, colorHex: '#f5f0d8', defaultConcentrationM: 1.01, stages: ['高中必修', '高中选修'], functionalGroups: ['油脂', '酯', '酯基'], aliases: ['硬脂酸甘油酯', '脂肪', '植物油', '动物油'] },
  { id: 'C17H35COOH', name: '硬脂酸', phase: 's', group: '有机物', molarMass: 284.48, density: 0.94, meltingPoint: 69.6, boilingPoint: 361, waterMiscible: false, colorHex: '#ffffff', pKa: [4.9], solidMorphology: 'crystal', stages: ['高中选修'], functionalGroups: ['羧酸', '羧基'], aliases: ['十八烷酸'], solubility25M: 0.00001 },
  { id: 'C17H35COONa', name: '硬脂酸钠', phase: 'aq', group: '有机物', molarMass: 306.46, density: 1.0, waterMiscible: true, colorHex: '#ffffff', stages: ['高中选修'], functionalGroups: ['羧酸盐', '酯'], aliases: ['肥皂有效成分'], ions: { 'Na+': 1, 'C17H35COO-': 1 } },
  { id: 'C3H5(OH)3', name: '甘油', phase: 'l', group: '有机物', molarMass: 92.09, density: 1.261, boilingPoint: 290, waterMiscible: true, colorHex: '#ffffff', stages: ['高中选修'], functionalGroups: ['醇', '羟基'], aliases: ['丙三醇'], defaultConcentrationM: 13.7 },
  { id: 'HOCH2CH2OH', name: '乙二醇', phase: 'l', group: '有机物', molarMass: 62.07, density: 1.113, boilingPoint: 197.3, waterMiscible: true, colorHex: '#ffffff', stages: ['高中选修'], functionalGroups: ['醇', '羟基'], aliases: ['甘醇'], defaultConcentrationM: 17.9 },
  { id: 'C2H5OC2H5', name: '乙醚', phase: 'l', group: '有机物', molarMass: 74.12, density: 0.713, boilingPoint: 34.6, waterMiscible: false, colorHex: '#ffffff', hazardTags: ['flammable'], stages: ['高中选修'], functionalGroups: ['醚', '醚键'], aliases: ['二乙醚'], solubility25M: 0.6, defaultConcentrationM: 9.6 },
  { id: 'H2NCH2COOH', name: '甘氨酸', phase: 's', group: '有机物', molarMass: 75.07, density: 1.16, meltingPoint: 233, waterMiscible: false, colorHex: '#ffffff', solidMorphology: 'crystal', pKa: [2.34, 9.6], stages: ['高中选修'], functionalGroups: ['氨基酸', '氨基', '羧基'], aliases: ['氨基乙酸'], solubility25M: 3.3 },
  { id: 'C6H5NH2', name: '苯胺', phase: 'l', group: '有机物', molarMass: 93.13, density: 1.022, boilingPoint: 184.1, waterMiscible: false, colorHex: '#f2e6cf', pKb: [9.4], hazardTags: ['toxic-gas'], stages: ['高中选修'], functionalGroups: ['胺', '氨基', '苯环'], aliases: ['氨基苯'], solubility25M: 0.36, defaultConcentrationM: 10.9 },
  { id: 'C6H5NO2', name: '硝基苯', phase: 'l', group: '有机物', molarMass: 123.11, density: 1.204, boilingPoint: 210.9, waterMiscible: false, colorHex: '#fff3c4', solidMorphology: 'crystal', stages: ['高中选修'], functionalGroups: ['硝基化合物', '苯环'], aliases: ['硝基苯'], solubility25M: 0.015, defaultConcentrationM: 9.8 },
  { id: 'C6H5Br', name: '溴苯', phase: 'l', group: '有机物', molarMass: 157.01, density: 1.495, boilingPoint: 156.2, waterMiscible: false, colorHex: '#ffffff', stages: ['高中选修'], functionalGroups: ['卤代烃', '苯环'], aliases: ['溴代苯'], solubility25M: 0.003, defaultConcentrationM: 9.5 },
  { id: 'C6H5CH=CH2', name: '苯乙烯', phase: 'l', group: '有机物', molarMass: 104.15, density: 0.906, boilingPoint: 145.2, waterMiscible: false, colorHex: '#ffffff', hazardTags: ['flammable'], stages: ['高中选修'], functionalGroups: ['烯烃', '芳香烃', '苯环'], aliases: ['乙烯基苯'], defaultConcentrationM: 8.7 },
  { id: 'C6H5COOH', name: '苯甲酸', phase: 's', group: '有机物', molarMass: 122.12, density: 1.32, meltingPoint: 122.4, boilingPoint: 249.2, waterMiscible: false, colorHex: '#ffffff', pKa: [4.2], solidMorphology: 'crystal', stages: ['高中选修'], functionalGroups: ['羧酸', '羧基', '苯环'], aliases: ['安息香酸'], ions: { 'H+': 1, 'C6H5COO-': 1 }, solubility25M: 0.028 },
  { id: 'C6H5COONa', name: '苯甲酸钠', phase: 'aq', group: '有机物', molarMass: 144.1, density: 1.0, waterMiscible: true, colorHex: '#ffffff', stages: ['高中选修'], functionalGroups: ['羧酸盐'], aliases: ['安息香酸钠'], ions: { 'Na+': 1, 'C6H5COO-': 1 } },
  { id: 'C6H5ONa', name: '苯酚钠', phase: 'aq', group: '有机物', molarMass: 116.09, density: 1.0, waterMiscible: true, colorHex: '#ffffff', stages: ['高中选修'], functionalGroups: ['酚盐'], aliases: ['苯氧基钠'], ions: { 'Na+': 1, 'C6H5O-': 1 } },
  { id: 'C6H2Br3OH', name: '2,4,6-三溴苯酚', phase: 's', group: '有机物', molarMass: 330.8, density: 2.0, meltingPoint: 96, waterMiscible: false, colorHex: '#fffdf5', solidMorphology: 'floc', stages: ['高中选修'], functionalGroups: ['酚', '卤代烃'], aliases: ['三溴苯酚'] },
  { id: 'Fe(C6H5O)6', name: '六苯氧基合铁(Ⅲ)酸', formula: 'H₃[Fe(C₆H₅O)₆]', elementFormula: 'C36H33FeO6', phase: 'aq', group: '有机物', molarMass: 625.43, density: 1.0, waterMiscible: true, colorHex: '#7b2fbe', molarAbsorptivity: 3500, stages: ['高中选修'], functionalGroups: ['络合物', '酚'], aliases: ['苯酚铁络合物', '紫色苯酚铁', '六苯氧基合铁酸'] },
  { id: 'CH3COONa', name: '乙酸钠', phase: 'aq', group: '有机物', molarMass: 82.03, density: 1.0, waterMiscible: true, colorHex: '#ffffff', stages: ['高中选修'], functionalGroups: ['羧酸盐'], aliases: ['醋酸钠'], ions: { 'Na+': 1, 'CH3COO-': 1 } },
  { id: 'CH3COONH4', name: '乙酸铵', phase: 'aq', group: '有机物', molarMass: 77.08, density: 1.0, waterMiscible: true, colorHex: '#ffffff', stages: ['高中选修'], functionalGroups: ['羧酸盐'], aliases: ['醋酸铵'], ions: { 'NH4+': 1, 'CH3COO-': 1 } },
  { id: 'HCOONa', name: '甲酸钠', phase: 'aq', group: '有机物', molarMass: 68.01, density: 1.0, waterMiscible: true, colorHex: '#ffffff', stages: ['高中选修'], functionalGroups: ['羧酸盐'], aliases: ['蚁酸钠'], ions: { 'Na+': 1, 'HCOO-': 1 } },
  { id: 'C2H5ONa', name: '乙醇钠', phase: 's', group: '有机物', molarMass: 68.05, density: 0.868, waterMiscible: false, colorHex: '#ffffff', solidMorphology: 'powder', stages: ['高中选修'], functionalGroups: ['醇盐'], aliases: ['乙氧基钠'], ions: { 'Na+': 1, 'C2H5O-': 1 } },
  { id: 'C6H4(CH3)NO2', name: '硝基甲苯', phase: 'l', group: '有机物', molarMass: 137.14, density: 1.16, boilingPoint: 238, waterMiscible: false, colorHex: '#fff6c8', stages: ['高中选修'], functionalGroups: ['硝基化合物', '芳香烃'], aliases: ['对硝基甲苯'], defaultConcentrationM: 8.46 },
  { id: 'C7H5N3O6', name: '三硝基甲苯', phase: 'l', group: '有机物', molarMass: 227.13, density: 1.654, meltingPoint: 80.1, waterMiscible: false, colorHex: '#fff2b0', solidMorphology: 'crystal', hazardTags: ['explosive', 'toxic-gas'], stages: ['高中选修'], functionalGroups: ['硝基化合物', '芳香烃'], aliases: ['TNT', '梯恩梯'], solubility25M: 0.0007, defaultConcentrationM: 7.28 },
  { id: 'C6H4Br2', name: '1,4-二溴苯', phase: 's', group: '有机物', molarMass: 235.9, density: 1.87, meltingPoint: 87, boilingPoint: 219, waterMiscible: false, colorHex: '#ffffff', solidMorphology: 'crystal', stages: ['高中选修'], functionalGroups: ['卤代烃', '苯环'], aliases: ['对二溴苯'] },
  { id: 'C6H12', name: '环己烷', phase: 'l', group: '有机物', molarMass: 84.16, density: 0.779, boilingPoint: 80.7, waterMiscible: false, colorHex: '#ffffff', hazardTags: ['flammable'], stages: ['高中选修'], functionalGroups: ['烷烃', '环烷烃'], aliases: ['六氢化苯'], defaultConcentrationM: 9.3 },
  { id: 'CH3Cl', name: '一氯甲烷', phase: 'g', group: '有机物', molarMass: 50.49, boilingPoint: -24.2, waterMiscible: false, colorHex: '#ffffff', hazardTags: ['flammable'], stages: ['高中选修'], functionalGroups: ['卤代烃'], aliases: ['氯甲烷'] },
  { id: 'CH2Cl2', name: '二氯甲烷', phase: 'l', group: '有机物', molarMass: 84.93, density: 1.325, boilingPoint: 39.6, waterMiscible: false, colorHex: '#ffffff', stages: ['高中选修'], functionalGroups: ['卤代烃'], aliases: ['二氯甲烷'], defaultConcentrationM: 15.6 },
  { id: 'CHCl3', name: '三氯甲烷', phase: 'l', group: '有机物', molarMass: 119.38, density: 1.489, boilingPoint: 61.2, waterMiscible: false, colorHex: '#ffffff', stages: ['高中选修'], functionalGroups: ['卤代烃'], aliases: ['氯仿'], defaultConcentrationM: 12.5 },
  { id: 'CHI3', name: '碘仿', phase: 's', group: '有机物', molarMass: 393.73, density: 4.008, meltingPoint: 123, waterMiscible: false, colorHex: '#f5e36b', solidMorphology: 'crystal', stages: ['高中选修'], functionalGroups: ['卤代烃'], aliases: ['三碘甲烷'] },
  { id: 'C2H4Br2', name: '1,2-二溴乙烷', phase: 'l', group: '有机物', molarMass: 187.86, density: 2.18, boilingPoint: 131.4, waterMiscible: false, colorHex: '#ffffff', hazardTags: ['toxic-gas'], stages: ['高中选修'], functionalGroups: ['卤代烃'], aliases: ['二溴乙烷'], defaultConcentrationM: 11.6 },
  { id: 'C2H3Cl', name: '氯乙烯', phase: 'g', group: '有机物', molarMass: 62.5, boilingPoint: -13.4, waterMiscible: false, colorHex: '#ffffff', hazardTags: ['flammable'], stages: ['高中选修'], functionalGroups: ['卤代烃', '烯烃'], aliases: ['氯乙烯单体'] },
  { id: 'C2H2O4', name: '乙二酸', phase: 's', group: '有机物', molarMass: 90.03, density: 1.9, meltingPoint: 189.5, waterMiscible: false, colorHex: '#ffffff', pKa: [1.25, 4.27], solidMorphology: 'crystal', stages: ['高中选修'], functionalGroups: ['羧酸', '羧基'], aliases: ['草酸'], solubility25M: 1.1 },
  { id: 'C6H12O7', name: '葡萄糖酸', phase: 'aq', group: '有机物', molarMass: 196.16, density: 1.0, waterMiscible: true, colorHex: '#ffffff', pKa: [3.86], stages: ['高中选修'], functionalGroups: ['羧酸', '羟基'], aliases: ['葡萄糖酸溶液'], ions: { 'H+': 1, 'C6H11O7-': 1 } },
  { id: 'C6H15NO7', name: '葡萄糖酸铵', phase: 'aq', group: '有机物', molarMass: 213.19, density: 1.0, waterMiscible: true, colorHex: '#ffffff', stages: ['高中选修'], functionalGroups: ['羧酸盐'], aliases: ['葡萄糖酸铵溶液'], ions: { 'NH4+': 1, 'C6H11O7-': 1 } },
  { id: 'Ag(NH3)2OH', name: '银氨溶液', phase: 'aq', group: '溶液', molarMass: 158.94, density: 1.0, waterMiscible: true, colorHex: '#fbfbfb', stages: ['高中选修'], functionalGroups: ['络合物'], aliases: ['氢氧化二氨合银', '托伦试剂', '银氨络合物'], ions: { 'Ag(NH3)2+': 1, 'OH-': 1 }, defaultConcentrationM: 0.05, lightSensitive: true },
  { id: 'Br2:CCl4', name: '溴的四氯化碳溶液', formula: 'Br₂', elementFormula: 'Br2', phase: 'org', group: '溶液', molarMass: 159.81, density: 1.59, waterMiscible: false, colorHex: '#b5451f', stages: ['高中选修'], functionalGroups: [], aliases: ['溴的CCl4溶液', '溴/CCl4', '溴的四氯化碳溶液'], defaultConcentrationM: 0.1, partitionKD: 30 },
  { id: 'I2:CCl4', name: '碘的四氯化碳溶液', formula: 'I₂', elementFormula: 'I2', phase: 'org', group: '溶液', molarMass: 253.81, density: 1.59, waterMiscible: false, colorHex: '#6a2a9a', molarAbsorptivity: 850, stages: ['高中选修'], functionalGroups: [], aliases: ['碘的CCl4溶液', '碘的四氯化碳溶液'], defaultConcentrationM: 0.05, partitionKD: 85 },
  { id: 'Zn(NH3)4(OH)2', name: '氢氧化四氨合锌', phase: 'aq', group: '溶液', molarMass: 163.5, density: 1.0, waterMiscible: true, colorHex: '#ffffff', stages: ['高中选修'], functionalGroups: ['络合物'], aliases: ['四氨合锌络离子溶液'], ions: { 'Zn(NH3)4^2+': 1, 'OH-': 2 } },
  { id: 'V2O5', name: '五氧化二钒', phase: 's', group: '氧化物', molarMass: 181.88, density: 3.36, waterMiscible: false, colorHex: '#d98b2b', solidMorphology: 'powder', stages: ['高中选修'], functionalGroups: [], aliases: ['五氧化二钒催化剂'] },
  { id: 'CaC2', name: '碳化钙', phase: 's', group: '固体', molarMass: 64.1, density: 2.22, meltingPoint: 2160, waterMiscible: false, colorHex: '#5b5f63', solidMorphology: 'block', stages: ['高中必修', '高中选修'], functionalGroups: [], aliases: ['电石', '乙炔钙'], hazardTags: ['flammable'] },
  { id: 'AgCN', name: '氰化银', phase: 's', group: '固体', density: 3.95, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['氰化银沉淀'] },
  { id: 'AgSCN', name: '硫氰酸银', phase: 's', group: '固体', density: 4.0, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['硫氰化银'] },
  { id: 'BaF2', name: '氟化钡', phase: 's', group: '固体', density: 4.89, colorHex: '#ffffff', solidMorphology: 'powder', aliases: ['氟化钡沉淀'] },
  { id: 'Ba3(PO4)2', name: '磷酸钡', phase: 's', group: '固体', density: 5.1, colorHex: '#ffffff', solidMorphology: 'floc' },
  { id: 'BaC2O4', name: '草酸钡', phase: 's', group: '固体', density: 4.0, colorHex: '#ffffff', solidMorphology: 'floc' },
  { id: 'CaC2O4', name: '草酸钙', phase: 's', group: '固体', density: 2.2, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['草酸钙沉淀'] },
  { id: 'CaCrO4', name: '铬酸钙', phase: 's', group: '固体', density: 2.9, colorHex: '#ffe421', solidMorphology: 'floc' },
  { id: 'CaHPO4', name: '磷酸氢钙', phase: 's', group: '固体', density: 2.9, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['磷酸一氢钙'] },
  { id: 'MgF2', name: '氟化镁', phase: 's', group: '固体', density: 3.15, colorHex: '#ffffff', solidMorphology: 'powder' },
  { id: 'Mg3(PO4)2', name: '磷酸镁', phase: 's', group: '固体', density: 2.2, colorHex: '#ffffff', solidMorphology: 'floc' },
  { id: 'MgC2O4', name: '草酸镁', phase: 's', group: '固体', density: 2.0, colorHex: '#ffffff', solidMorphology: 'floc' },
  { id: 'AlPO4', name: '磷酸铝', phase: 's', group: '固体', density: 2.57, colorHex: '#ffffff', solidMorphology: 'floc' },
  { id: 'Zn3(PO4)2', name: '磷酸锌', phase: 's', group: '固体', density: 3.0, colorHex: '#ffffff', solidMorphology: 'floc' },
  { id: 'FePO4', name: '磷酸铁', phase: 's', group: '固体', density: 3.0, colorHex: '#f3d9a4', solidMorphology: 'floc' },
  { id: 'CuBr', name: '溴化亚铜', phase: 's', group: '固体', density: 4.7, colorHex: '#ffffff', solidMorphology: 'floc' },
  { id: 'PbBr2', name: '溴化铅', phase: 's', group: '固体', density: 6.66, colorHex: '#ffffff', solidMorphology: 'floc' },
  { id: 'PbCO3', name: '碳酸铅', phase: 's', group: '固体', density: 6.58, colorHex: '#ffffff', solidMorphology: 'floc' },
  { id: 'PbCrO4', name: '铬酸铅', phase: 's', group: '固体', density: 6.12, colorHex: '#ffe421', solidMorphology: 'floc', aliases: ['铬黄', '黄色铬酸铅'] },
  { id: 'PbF2', name: '氟化铅', phase: 's', group: '固体', density: 8.45, colorHex: '#ffffff', solidMorphology: 'floc' },
  { id: 'Pb3(PO4)2', name: '磷酸铅', phase: 's', group: '固体', density: 6.9, colorHex: '#ffffff', solidMorphology: 'floc' },
  { id: 'MnS', name: '硫化锰', phase: 's', group: '固体', density: 4.0, colorHex: '#f0c8c8', solidMorphology: 'floc', aliases: ['肉色硫化锰'] },
  { id: 'CoS', name: '硫化钴', phase: 's', group: '固体', density: 5.06, colorHex: '#242326', solidMorphology: 'floc' },
  { id: 'Cd(OH)2', name: '氢氧化镉', phase: 's', group: '固体', density: 4.79, colorHex: '#ffffff', solidMorphology: 'floc' },
  { id: 'CdCO3', name: '碳酸镉', phase: 's', group: '固体', density: 4.26, colorHex: '#ffffff', solidMorphology: 'floc' },
  { id: 'HgS', name: '硫化汞', phase: 's', group: '固体', density: 8.1, colorHex: '#241c1a', solidMorphology: 'floc', aliases: ['辰砂', '朱砂', '黑色硫化汞'] },
  { id: 'Hg2Cl2', name: '氯化亚汞', phase: 's', group: '固体', density: 7.15, colorHex: '#ffffff', solidMorphology: 'powder', aliases: ['甘汞'] },
  { id: 'HgI2', name: '碘化汞', phase: 's', group: '固体', density: 6.36, colorHex: '#d9422b', solidMorphology: 'floc', aliases: ['红色碘化汞'] },
  { id: 'SrF2', name: '氟化锶', phase: 's', group: '固体', density: 4.24, colorHex: '#ffffff', solidMorphology: 'floc' },
  { id: 'Li3PO4', name: '磷酸锂', phase: 's', group: '固体', density: 2.54, colorHex: '#ffffff', solidMorphology: 'floc' },
  { id: 'LiF', name: '氟化锂', phase: 's', group: '固体', density: 2.64, colorHex: '#ffffff', solidMorphology: 'powder' },
  { id: 'MgNH4PO4', name: '磷酸铵镁', phase: 's', group: '固体', density: 1.71, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['鸟粪石'] },
  { id: 'MnCO3', name: '碳酸锰', phase: 's', group: '固体', density: 3.7, colorHex: '#f5d6cf', solidMorphology: 'floc' },
  { id: 'NiCO3', name: '碳酸镍', phase: 's', group: '固体', density: 4.4, colorHex: '#a9d18e', solidMorphology: 'floc' },
  { id: 'CoCO3', name: '碳酸钴', phase: 's', group: '固体', density: 4.13, colorHex: '#d98a9c', solidMorphology: 'floc' },
  { id: 'AgOH', name: '氢氧化银', phase: 's', group: '固体', density: 5.7, colorHex: '#f5f5f5', solidMorphology: 'floc', aliases: ['白色氢氧化银'] },
  { id: 'C2H2Br4', name: '1,1,2,2-四溴乙烷', phase: 'l', group: '有机物', molarMass: 345.65, density: 2.96, boilingPoint: 243, waterMiscible: false, colorHex: '#ffffff', stages: ['高中选修'], functionalGroups: ['卤代烃'], aliases: ['四溴乙烷'], defaultConcentrationM: 8.56 },
  { id: 'CH3ONa', name: '甲醇钠', phase: 's', group: '有机物', molarMass: 54.02, density: 0.97, waterMiscible: false, colorHex: '#ffffff', solidMorphology: 'powder', stages: ['高中选修'], functionalGroups: ['醇盐'], aliases: ['甲氧基钠'], ions: { 'Na+': 1, 'CH3O-': 1 } },
  { id: 'HCOONH4', name: '甲酸铵', phase: 'aq', group: '有机物', molarMass: 63.06, density: 1.0, waterMiscible: true, colorHex: '#ffffff', stages: ['高中选修'], functionalGroups: ['羧酸盐'], aliases: ['甲酸铵溶液'], ions: { 'NH4+': 1, 'HCOO-': 1 } },
  { id: 'I2:g', name: '碘蒸气', formula: 'I₂', elementFormula: 'I2', phase: 'g', group: '单质', molarMass: 253.81, boilingPoint: 184.3, waterMiscible: false, colorHex: '#9b59b6', hazardTags: ['toxic-gas'], stages: ['初中', '高中必修'], aliases: ['紫红色碘蒸气', '碘汽'] },
  { id: 'yeast', name: '酵母', formula: 'C', elementFormula: 'C', phase: 's', group: '有机物', molarMass: 12.01, density: 1.1, waterMiscible: false, colorHex: '#d8c39e', solidMorphology: 'powder', stages: ['高中选修'], aliases: ['酵母菌', '酒曲', '发酵酶'] },
  { id: 'KOH:s', name: '氢氧化钾固体', formula: 'KOH', elementFormula: 'KOH', phase: 's', group: '碱', molarMass: 56.11, density: 2.04, meltingPoint: 360, waterMiscible: true, colorHex: '#ffffff', solidMorphology: 'granule', hazardTags: ['corrosive'], solubility25M: 19.8, dissolutionHeatKJPerMol: -57.6, aliases: ['苛性钾固体', '氢氧化钾'] },
  { id: 'CuCl2:s', name: '氯化铜固体', formula: 'CuCl₂', elementFormula: 'CuCl2', phase: 's', group: '盐', molarMass: 134.45, density: 3.39, waterMiscible: true, colorHex: '#4f8f54', solidMorphology: 'crystal', solubility25M: 5.4, dissolutionHeatKJPerMol: -36.5, aliases: ['无水氯化铜', '氯化铜'] },
]

/** Overrides for legacy (313) inorganic species and some new ones. */
const OVERRIDES: Record<string, Partial<SpeciesSpec>> = {
  'H2O': { density: 1.0, boilingPoint: 100, meltingPoint: 0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 55.5, partitionKD: 0, aliases: ['水', '蒸馏水', '溶剂水'] },
  'H2O2': { density: 1.11, boilingPoint: 150, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 9.8, pKa: [11.62], hazardTags: ['oxidizer', 'corrosive'], lightSensitive: true, aliases: ['过氧化氢', '双氧水', '30%过氧化氢溶液'], dissolutionHeatKJPerMol: -2 },
  'H2O:g': { molarMass: 18.015, colorHex: '#ffffff', aliases: ['水蒸气'] },
  'HCl': { density: 1.0, boilingPoint: 110, waterMiscible: true, pKa: [-6], hazardTags: ['corrosive'], defaultConcentrationM: 0.1, aliases: ['稀盐酸', '盐酸'] },
  'HCl:conc': { density: 1.19, boilingPoint: 48.7, waterMiscible: true, pKa: [-6], hazardTags: ['corrosive', 'toxic-gas'], defaultConcentrationM: 12, aliases: ['浓盐酸', '发烟盐酸'] },
  'H2SO4': { density: 1.0, boilingPoint: 120, waterMiscible: true, pKa: [-3, 1.99], hazardTags: ['corrosive'], defaultConcentrationM: 0.1, aliases: ['稀硫酸', '硫酸溶液'] },
  'H2SO4:conc': { density: 1.84, boilingPoint: 337, waterMiscible: true, pKa: [-3, 1.99], hazardTags: ['corrosive', 'oxidizer'], defaultConcentrationM: 18, aliases: ['浓硫酸', '98%硫酸'] },
  'HNO3': { density: 1.0, boilingPoint: 100, waterMiscible: true, pKa: [-1.4], hazardTags: ['corrosive', 'oxidizer'], defaultConcentrationM: 0.1, aliases: ['稀硝酸', '硝酸溶液'] },
  'HNO3:conc': { density: 1.42, boilingPoint: 83, waterMiscible: true, pKa: [-1.4], hazardTags: ['corrosive', 'oxidizer', 'toxic-gas'], lightSensitive: true, defaultConcentrationM: 15, aliases: ['浓硝酸', '发烟硝酸'] },
  'HBr': { density: 1.0, boilingPoint: 100, waterMiscible: true, pKa: [-9], hazardTags: ['corrosive'], defaultConcentrationM: 0.1, aliases: ['氢溴酸'] },
  'H3PO4': { density: 1.0, boilingPoint: 158, waterMiscible: true, pKa: [2.15, 7.2, 12.35], hazardTags: ['corrosive'], defaultConcentrationM: 0.1, aliases: ['磷酸溶液'] },
  'H2CO3': { pKa: [6.35, 10.33], waterMiscible: true, colorHex: '#ffffff', aliases: ['碳酸溶液'] },
  'H2SO3': { pKa: [1.85, 7.2], waterMiscible: true, colorHex: '#ffffff', aliases: ['亚硫酸溶液'] },
  'H2S:aq': { pKa: [7.0, 12.9], waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, solubility25M: 0.1, hazardTags: ['toxic-gas'], aliases: ['氢硫酸', '硫化氢水溶液'] },
  'H2S': { pKa: [7.0, 12.9], boilingPoint: -60.3, waterMiscible: false, colorHex: '#ffffff', hazardTags: ['toxic-gas'], solubility25M: 0.1, aliases: ['硫化氢'] },
  'HClO': { pKa: [7.53], waterMiscible: true, colorHex: '#ffffff', lightSensitive: true, aliases: ['次氯酸溶液'] },
  'H2SiO3': { pKa: [9.8], waterMiscible: false, colorHex: '#ffffff', aliases: ['硅酸'] },
  'H2SiO3:aq': { pKa: [9.8], waterMiscible: true, colorHex: '#ffffff', aliases: ['硅酸溶胶'] },
  'NaOH': { density: 1.0, boilingPoint: 105, waterMiscible: true, hazardTags: ['corrosive'], defaultConcentrationM: 0.1, solubility25M: 26, dissolutionHeatKJPerMol: -44.5, aliases: ['氢氧化钠', '烧碱', '火碱', '苛性钠'] },
  'NaOH:s': { density: 2.13, meltingPoint: 318, waterMiscible: true, colorHex: '#ffffff', hazardTags: ['corrosive'], solidMorphology: 'granule', dissolutionHeatKJPerMol: -44.5, solubility25M: 26, aliases: ['氢氧化钠', '烧碱', '火碱', '苛性钠', '固碱'] },
  'KOH': { density: 1.0, waterMiscible: true, hazardTags: ['corrosive'], defaultConcentrationM: 0.1, solubility25M: 19.8, dissolutionHeatKJPerMol: -57.6, aliases: ['氢氧化钾', '苛性钾'] },
  'Ca(OH)2': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.02, solubility25M: 0.02, aliases: ['澄清石灰水', '石灰水', '氢氧化钙溶液', '新制石灰水'] },
  'Ca(OH)2:s': { density: 2.21, waterMiscible: false, colorHex: '#ffffff', solidMorphology: 'powder', solubility25M: 0.02, aliases: ['熟石灰', '消石灰', '氢氧化钙'] },
  'Ba(OH)2': { density: 1.0, waterMiscible: true, hazardTags: ['corrosive', 'toxic-gas'], defaultConcentrationM: 0.1, aliases: ['氢氧化钡溶液'] },
  'NH3': { boilingPoint: -33.3, waterMiscible: true, colorHex: '#ffffff', pKb: [4.75], hazardTags: ['toxic-gas'], solubility25M: 18, aliases: ['氨气', '氨'] },
  'NH3·H2O': { density: 1.0, waterMiscible: true, pKb: [4.75], colorHex: '#ffffff', hazardTags: ['corrosive'], defaultConcentrationM: 0.1, ions: { 'NH4+': 1, 'OH-': 1 }, aliases: ['氨水', '一水合氨'] },
  'CuSO4': { density: 1.0, waterMiscible: true, colorHex: '#1597ef', molarAbsorptivity: 12, hazardTags: ['toxic-gas'], defaultConcentrationM: 0.1, solubility25M: 1.4, aliases: ['硫酸铜溶液', '胆矾溶液', '蓝矾溶液'] },
  'CuSO4:s': { density: 3.6, waterMiscible: true, colorHex: '#ffffff', solidMorphology: 'powder', dissolutionHeatKJPerMol: -66.5, solubility25M: 1.4, aliases: ['无水硫酸铜', '白色硫酸铜'] },
  'CuSO4·5H2O': { density: 2.286, waterMiscible: true, colorHex: '#1597ef', solidMorphology: 'crystal', solubility25M: 1.4, dissolutionHeatKJPerMol: 11.7, aliases: ['胆矾', '蓝矾', '五水硫酸铜'] },
  'NaCl': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, solubility25M: 6.1, dissolutionHeatKJPerMol: 3.9, aliases: ['氯化钠溶液', '食盐水', '生理盐水'] },
  'NaCl:s': { density: 2.17, waterMiscible: true, colorHex: '#ffffff', solidMorphology: 'crystal', solubility25M: 6.1, dissolutionHeatKJPerMol: 3.9, aliases: ['氯化钠', '食盐', '盐'] },
  'Na2CO3': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 2.0, solubility25M: 2.0, aliases: ['碳酸钠溶液', '纯碱', '苏打', '饱和碳酸钠溶液', '饱和Na2CO3'] },
  'Na2CO3:s': { density: 2.54, waterMiscible: true, colorHex: '#ffffff', solidMorphology: 'powder', solubility25M: 2.0, dissolutionHeatKJPerMol: -25.1, aliases: ['碳酸钠', '纯碱', '苏打'] },
  'Na2CO3·10H2O': { density: 1.44, waterMiscible: true, colorHex: '#ffffff', solidMorphology: 'crystal', solubility25M: 2.0, dissolutionHeatKJPerMol: 69.0, aliases: ['十水碳酸钠', '晶碱'] },
  'NaHCO3': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, solubility25M: 1.2, aliases: ['碳酸氢钠溶液', '小苏打溶液'] },
  'NaHCO3:s': { density: 2.2, waterMiscible: true, colorHex: '#ffffff', solidMorphology: 'powder', solubility25M: 1.2, dissolutionHeatKJPerMol: 18.7, aliases: ['碳酸氢钠', '小苏打'] },
  'FeCl3': { density: 1.0, waterMiscible: true, colorHex: '#ffa822', hazardTags: ['corrosive'], defaultConcentrationM: 0.1, aliases: ['氯化铁溶液', '三氯化铁溶液'] },
  'FeCl2': { density: 1.0, waterMiscible: true, colorHex: '#8dcc99', defaultConcentrationM: 0.1, aliases: ['氯化亚铁溶液'] },
  'AgNO3': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', lightSensitive: true, hazardTags: ['corrosive'], defaultConcentrationM: 0.1, solubility25M: 15, aliases: ['硝酸银溶液', '硝酸银'] },
  'AgNO3:s': { density: 4.35, waterMiscible: true, colorHex: '#ffffff', solidMorphology: 'crystal', lightSensitive: true, hazardTags: ['corrosive'], solubility25M: 15, dissolutionHeatKJPerMol: 22.6, aliases: ['硝酸银晶体', '硝酸银'] },
  'KMnO4': { density: 1.0, waterMiscible: true, colorHex: '#6c2d91', molarAbsorptivity: 2200, hazardTags: ['oxidizer', 'corrosive'], defaultConcentrationM: 0.02, aliases: ['高锰酸钾溶液', '酸性高锰酸钾溶液', '酸性KMnO4'] },
  'KMnO4:s': { density: 2.7, waterMiscible: true, colorHex: '#4b1f66', solidMorphology: 'crystal', hazardTags: ['oxidizer'], solubility25M: 0.4, dissolutionHeatKJPerMol: 43.6, aliases: ['高锰酸钾', '高锰酸钾晶体'] },
  'K2Cr2O7': { density: 1.0, waterMiscible: true, colorHex: '#f26412', molarAbsorptivity: 3000, hazardTags: ['oxidizer', 'toxic-gas'], defaultConcentrationM: 0.1, solubility25M: 0.4, aliases: ['重铬酸钾溶液', '重铬酸钾'] },
  'K2CrO4': { density: 1.0, waterMiscible: true, colorHex: '#ffdd00', molarAbsorptivity: 1800, hazardTags: ['toxic-gas'], defaultConcentrationM: 0.1, aliases: ['铬酸钾溶液'] },
  'Na2CrO4': { density: 1.0, waterMiscible: true, colorHex: '#ffdf35', defaultConcentrationM: 0.1, aliases: ['铬酸钠溶液'] },
  'Na2Cr2O7': { density: 1.0, waterMiscible: true, colorHex: '#ff8811', defaultConcentrationM: 0.1, aliases: ['重铬酸钠溶液'] },
  'Fe(SCN)3': { density: 1.0, waterMiscible: true, colorHex: '#b21113', molarAbsorptivity: 4500, defaultConcentrationM: 0.001, aliases: ['硫氰酸铁', '硫氰化铁'] },
  'Cu(NH3)4SO4': { density: 1.0, waterMiscible: true, colorHex: '#2037b9', molarAbsorptivity: 60, defaultConcentrationM: 0.05, aliases: ['硫酸四氨合铜', '硫酸四氨合铜溶液'] },
  'Cu(NH3)4(OH)2': { density: 1.0, waterMiscible: true, colorHex: '#2436bd', defaultConcentrationM: 0.05, aliases: ['氢氧化四氨合铜', '深蓝色铜氨溶液'] },
  'Ag(NH3)2Cl': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', ions: { 'Ag(NH3)2+': 1, 'Cl-': 1 }, aliases: ['二氨合银氯化物', '氯化二氨合银'] },
  'Cu': { density: 8.96, boilingPoint: 2562, meltingPoint: 1085, colorHex: '#b85834', solidMorphology: 'strip', aliases: ['铜', '铜片', '紫铜'] },
  'Cu2O': { density: 6.0, colorHex: '#c5532d', solidMorphology: 'powder', aliases: ['氧化亚铜', '红色氧化亚铜'] },
  'Cu:powder': { density: 8.96, colorHex: '#b85834', solidMorphology: 'powder', aliases: ['铜粉'] },
  'Fe': { density: 7.87, boilingPoint: 2750, meltingPoint: 1538, colorHex: '#666c73', solidMorphology: 'powder', aliases: ['铁', '铁粉'] },
  'Fe:piece': { density: 7.87, colorHex: '#666c73', solidMorphology: 'block', aliases: ['铁块', '铁片', '铁钉'] },
  'Zn': { density: 7.14, boilingPoint: 907, meltingPoint: 419.5, colorHex: '#a6afbb', solidMorphology: 'granule', aliases: ['锌', '锌粒'] },
  'Zn:powder': { density: 7.14, colorHex: '#a6afbb', solidMorphology: 'powder', aliases: ['锌粉'] },
  'Mg': { density: 1.74, boilingPoint: 1090, meltingPoint: 650, colorHex: '#c4cbd3', solidMorphology: 'strip', aliases: ['镁', '镁条'] },
  'Mg:powder': { density: 1.74, colorHex: '#c4cbd3', solidMorphology: 'powder', aliases: ['镁粉'] },
  'Al': { density: 2.7, boilingPoint: 2519, meltingPoint: 660.3, colorHex: '#c6d0d9', solidMorphology: 'strip', aliases: ['铝', '铝片'] },
  'Al:powder': { density: 2.7, colorHex: '#c6d0d9', solidMorphology: 'powder', aliases: ['铝粉'] },
  'Ag': { density: 10.49, boilingPoint: 2162, meltingPoint: 961.8, colorHex: '#c7ced5', solidMorphology: 'foil', aliases: ['银', '银片', '银丝'] },
  'Au': { density: 19.3, boilingPoint: 2856, meltingPoint: 1064, colorHex: '#ffcf23', solidMorphology: 'foil', aliases: ['金', '黄金'] },
  'Pb': { density: 11.34, boilingPoint: 1749, meltingPoint: 327.5, colorHex: '#8c92a2', solidMorphology: 'block', aliases: ['铅', '铅块'] },
  'Sn': { density: 7.28, boilingPoint: 2602, meltingPoint: 231.9, colorHex: '#bbc7cb', solidMorphology: 'granule', aliases: ['锡', '锡粒'] },
  'Ba': { density: 3.51, boilingPoint: 1870, meltingPoint: 727, colorHex: '#999999', solidMorphology: 'granule', aliases: ['钡'] },
  'Hg': { density: 13.53, boilingPoint: 356.7, meltingPoint: -38.8, colorHex: '#bbc0c7', aliases: ['汞', '水银'] },
  'I2': { density: 4.93, boilingPoint: 184.3, meltingPoint: 113.7, colorHex: '#4a4163', solidMorphology: 'crystal', hazardTags: ['toxic-gas'], aliases: ['碘', '碘单质', '碘晶体'] },
  'I2:aq': { density: 1.0, waterMiscible: true, colorHex: '#ab5b18', molarAbsorptivity: 750, defaultConcentrationM: 0.0013, solubility25M: 0.0013, partitionKD: 85, aliases: ['碘水', '碘溶液'] },
  'Br2': { density: 3.102, boilingPoint: 58.8, meltingPoint: -7.2, waterMiscible: false, colorHex: '#b75517', hazardTags: ['corrosive', 'toxic-gas', 'oxidizer'], defaultConcentrationM: 19.5, partitionKD: 30, aliases: ['液溴', '溴', '溴单质'] },
  'Br2:aq': { density: 1.0, waterMiscible: true, colorHex: '#f58e1f', molarAbsorptivity: 100, defaultConcentrationM: 0.2, solubility25M: 0.21, partitionKD: 30, aliases: ['溴水', '溴水溶液'] },
  'Cl2:aq': { density: 1.0, waterMiscible: true, colorHex: '#d8ea59', defaultConcentrationM: 0.09, solubility25M: 0.09, hazardTags: ['toxic-gas', 'oxidizer'], aliases: ['氯水', '新制氯水'] },
  'O3:aq': { density: 1.0, waterMiscible: true, colorHex: '#cfe9ff', defaultConcentrationM: 0.01, aliases: ['臭氧水'] },
  'Cl2': { boilingPoint: -34.0, waterMiscible: false, colorHex: '#bacd38', hazardTags: ['toxic-gas', 'oxidizer'], solubility25M: 0.09, aliases: ['氯气'] },
  'O2': { boilingPoint: -183, waterMiscible: false, colorHex: '#ffffff', solubility25M: 0.0013, aliases: ['氧气'] },
  'H2': { boilingPoint: -252.9, waterMiscible: false, colorHex: '#ffffff', solubility25M: 0.0008, hazardTags: ['flammable'], aliases: ['氢气'] },
  'N2': { boilingPoint: -195.8, waterMiscible: false, colorHex: '#ffffff', solubility25M: 0.0006, aliases: ['氮气'] },
  'CO2': { boilingPoint: -78.5, waterMiscible: false, colorHex: '#ffffff', solubility25M: 0.034, aliases: ['二氧化碳', '碳酸气'] },
  'CO': { boilingPoint: -191.5, waterMiscible: false, colorHex: '#ffffff', hazardTags: ['toxic-gas', 'flammable'], solubility25M: 0.001, aliases: ['一氧化碳'] },
  'SO2': { boilingPoint: -10, waterMiscible: false, colorHex: '#ffffff', hazardTags: ['toxic-gas'], solubility25M: 1.2, aliases: ['二氧化硫'] },
  'SO3': { boilingPoint: 44.8, waterMiscible: false, colorHex: '#ffffff', hazardTags: ['toxic-gas', 'corrosive'], aliases: ['三氧化硫'] },
  'NO': { boilingPoint: -151.8, waterMiscible: false, colorHex: '#ffffff', hazardTags: ['toxic-gas'], aliases: ['一氧化氮'] },
  'NO2': { boilingPoint: 21.2, waterMiscible: false, colorHex: '#af4a22', hazardTags: ['toxic-gas'], aliases: ['二氧化氮'] },
  'N2O4': { boilingPoint: 21.15, waterMiscible: false, colorHex: '#c9b8a8', hazardTags: ['toxic-gas'], aliases: ['四氧化二氮'] },
  'O3': { boilingPoint: -111.9, waterMiscible: false, colorHex: '#94dbff', hazardTags: ['oxidizer', 'toxic-gas'], aliases: ['臭氧'] },
  'He': { boilingPoint: -268.9, waterMiscible: false, colorHex: '#ffffff', aliases: ['氦气'] },
  'Ar': { boilingPoint: -185.8, waterMiscible: false, colorHex: '#ffffff', aliases: ['氩气'] },
  'Na': { density: 0.97, boilingPoint: 883, meltingPoint: 97.8, colorHex: '#dde4ef', solidMorphology: 'block', hazardTags: ['flammable'], aliases: ['钠', '金属钠'] },
  'K': { density: 0.86, boilingPoint: 759, meltingPoint: 63.5, colorHex: '#d9dfe7', solidMorphology: 'block', hazardTags: ['flammable'], aliases: ['钾', '金属钾'] },
  'Li': { density: 0.534, boilingPoint: 1317, meltingPoint: 180.5, colorHex: '#c4c6c6', solidMorphology: 'strip', aliases: ['锂'] },
  'Rb': { density: 1.532, boilingPoint: 688, meltingPoint: 39.3, colorHex: '#d6dbe4', solidMorphology: 'block', hazardTags: ['flammable'], aliases: ['铷'] },
  'Cs': { density: 1.93, boilingPoint: 671, meltingPoint: 28.5, colorHex: '#e3cb93', solidMorphology: 'block', hazardTags: ['flammable'], aliases: ['铯'] },
  'Sr': { density: 2.64, boilingPoint: 1377, meltingPoint: 777, colorHex: '#bec7d3', solidMorphology: 'granule', aliases: ['锶'] },
  'Ca': { density: 1.55, boilingPoint: 1484, meltingPoint: 842, colorHex: '#c1cad8', solidMorphology: 'granule', aliases: ['钙'] },
  'C': { density: 2.25, boilingPoint: 4827, colorHex: '#28323b', solidMorphology: 'powder', aliases: ['木炭', '碳', '活性炭'] },
  'S': { density: 2.07, boilingPoint: 444.6, meltingPoint: 115.2, colorHex: '#ffdf34', solidMorphology: 'powder', aliases: ['硫粉', '硫磺', '硫'] },
  'P': { density: 2.2, boilingPoint: 280, meltingPoint: 44.1, colorHex: '#b3392a', solidMorphology: 'powder', aliases: ['红磷', '磷'] },
  'Si': { density: 2.33, boilingPoint: 3538, meltingPoint: 1414, colorHex: '#646978', solidMorphology: 'powder', aliases: ['硅', '硅单质'] },
  'Mn': { density: 7.21, colorHex: '#676973', solidMorphology: 'granule', aliases: ['锰'] },
  'Cr': { density: 7.19, colorHex: '#aaaab8', solidMorphology: 'granule', aliases: ['铬'] },
  'CuO': { density: 6.31, colorHex: '#282a30', solidMorphology: 'powder', aliases: ['氧化铜', '黑色氧化铜'] },
  'CaO': { density: 3.34, colorHex: '#f4f3ea', solidMorphology: 'powder', dissolutionHeatKJPerMol: -65, aliases: ['氧化钙', '生石灰'] },
  'Fe2O3': { density: 5.24, colorHex: '#b64921', solidMorphology: 'powder', aliases: ['氧化铁', '铁红', '三氧化二铁'] },
  'Fe3O4': { density: 5.17, colorHex: '#292b30', solidMorphology: 'powder', aliases: ['四氧化三铁', '磁铁矿'] },
  'FeO': { density: 5.7, colorHex: '#444649', solidMorphology: 'powder', aliases: ['氧化亚铁'] },
  'MnO2': { density: 5.03, colorHex: '#372e34', solidMorphology: 'powder', aliases: ['二氧化锰', '黑色二氧化锰'] },
  'MgO': { density: 3.58, colorHex: '#ffffff', solidMorphology: 'powder', aliases: ['氧化镁'] },
  'ZnO': { density: 5.61, colorHex: '#ffffff', solidMorphology: 'powder', aliases: ['氧化锌'] },
  'Al2O3': { density: 3.95, colorHex: '#ffffff', solidMorphology: 'powder', aliases: ['氧化铝', '刚玉'] },
  'SiO2': { density: 2.65, colorHex: '#e8e8e8', solidMorphology: 'powder', aliases: ['二氧化硅', '石英砂'] },
  'Na2O': { density: 2.27, colorHex: '#ffffff', solidMorphology: 'powder', aliases: ['氧化钠'] },
  'Na2O2': { density: 2.805, colorHex: '#fff59a', solidMorphology: 'powder', hazardTags: ['oxidizer', 'corrosive'], aliases: ['过氧化钠', '淡黄色过氧化钠'] },
  'P2O5': { density: 2.39, colorHex: '#ffffff', solidMorphology: 'powder', aliases: ['五氧化二磷'] },
  'K2O': { density: 2.32, colorHex: '#ffffff', solidMorphology: 'powder', aliases: ['氧化钾'] },
  'BaO': { density: 5.72, colorHex: '#ffffff', solidMorphology: 'powder', aliases: ['氧化钡'] },
  'HgO': { density: 11.14, colorHex: '#d54c1b', solidMorphology: 'powder', aliases: ['氧化汞', '红色氧化汞'] },
  'Ag2O': { density: 7.14, colorHex: '#4b3a2a', solidMorphology: 'powder', aliases: ['氧化银', '棕黑色氧化银'] },
  'CaCO3': { density: 2.71, colorHex: '#ffffff', solidMorphology: 'powder', aliases: ['碳酸钙', '石灰石', '大理石'] },
  'Cu(OH)2': { density: 3.37, colorHex: '#3bafff', solidMorphology: 'floc', aliases: ['氢氧化铜', '蓝色氢氧化铜', '新制氢氧化铜', '新制Cu(OH)2', '氢氧化铜悬浊液'] },
  'Fe(OH)3': { density: 4.0, colorHex: '#ab4a28', solidMorphology: 'floc', aliases: ['氢氧化铁', '红褐色氢氧化铁'] },
  'Fe(OH)2': { density: 3.4, colorHex: '#a2b69e', solidMorphology: 'floc', aliases: ['氢氧化亚铁', '白色氢氧化亚铁', '灰绿色氢氧化亚铁'] },
  'Mg(OH)2': { density: 2.36, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['氢氧化镁'] },
  'Zn(OH)2': { density: 3.05, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['氢氧化锌'] },
  'Al(OH)3': { density: 2.42, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['氢氧化铝', '两性氢氧化铝'] },
  'Pb(OH)2': { density: 7.59, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['氢氧化铅'] },
  'Mn(OH)2': { density: 3.26, colorHex: '#ffd9df', solidMorphology: 'floc', aliases: ['氢氧化锰'] },
  'Cu2(OH)2CO3': { density: 4.0, colorHex: '#5db794', solidMorphology: 'powder', aliases: ['碱式碳酸铜', '铜绿', '孔雀石'] },
  'AgCl': { density: 5.56, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['氯化银', '白色氯化银'] },
  'AgBr': { density: 6.47, colorHex: '#ffe8a6', solidMorphology: 'floc', lightSensitive: true, aliases: ['溴化银', '淡黄色溴化银'] },
  'AgI': { density: 5.68, colorHex: '#ffdc18', solidMorphology: 'floc', lightSensitive: true, aliases: ['碘化银', '黄色碘化银'] },
  'PbI2': { density: 6.16, colorHex: '#ffcd00', solidMorphology: 'floc', aliases: ['碘化铅', '金黄色碘化铅'] },
  'BaSO4': { density: 4.25, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['硫酸钡', '钡餐'] },
  'BaSO3': { density: 4.0, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['亚硫酸钡'] },
  'CaSO3': { density: 2.9, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['亚硫酸钙'] },
  'FeS': { density: 4.84, colorHex: '#363838', solidMorphology: 'granule', aliases: ['硫化亚铁', '黑色硫化亚铁'] },
  'Cu2S': { density: 5.6, colorHex: '#302b32', solidMorphology: 'powder', aliases: ['硫化亚铜'] },
  'CuS': { density: 4.6, colorHex: '#232527', solidMorphology: 'floc', aliases: ['硫化铜', '黑色硫化铜'] },
  'ZnS': { density: 4.09, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['硫化锌'] },
  'Ag2S': { density: 7.23, colorHex: '#242326', solidMorphology: 'floc', aliases: ['硫化银', '黑色硫化银'] },
  'PbS': { density: 7.6, colorHex: '#252830', solidMorphology: 'floc', aliases: ['硫化铅'] },
  'CuCl': { density: 4.14, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['氯化亚铜'] },
  'CaSiO3': { density: 2.9, colorHex: '#ffffff', solidMorphology: 'powder', aliases: ['硅酸钙'] },
  'Ca3(PO4)2': { density: 3.14, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['磷酸钙'] },
  'Ag3PO4': { density: 6.37, colorHex: '#ffdf44', solidMorphology: 'floc', aliases: ['磷酸银'] },
  'K2MnO4': { density: 2.78, colorHex: '#1b9948', solidMorphology: 'crystal', aliases: ['锰酸钾'] },
  'FeS2': { density: 5.0, colorHex: '#b49731', solidMorphology: 'crystal', aliases: ['黄铁矿', '二硫化亚铁'] },
  'Mg3N2': { density: 2.71, colorHex: '#ede465', solidMorphology: 'powder', aliases: ['氮化镁'] },
  'Al2S3': { density: 2.02, colorHex: '#e8d75a', solidMorphology: 'powder', aliases: ['硫化铝'] },
  'Fe2O3·3H2O': { density: 3.5, colorHex: '#b75a28', solidMorphology: 'powder', aliases: ['水合氧化铁', '铁锈', '氢氧化铁锈'] },
  'Fe2(SO4)3': { density: 1.0, waterMiscible: true, colorHex: '#d9a13b', defaultConcentrationM: 0.1, aliases: ['硫酸铁溶液'] },
  'FeSO4': { density: 1.0, waterMiscible: true, colorHex: '#8dcc99', defaultConcentrationM: 0.1, aliases: ['硫酸亚铁溶液', '绿矾溶液'] },
  'CuCl2': { density: 1.0, waterMiscible: true, colorHex: '#18bbbf', defaultConcentrationM: 0.1, aliases: ['氯化铜溶液'] },
  'Cu(NO3)2': { density: 1.0, waterMiscible: true, colorHex: '#1f8fe0', defaultConcentrationM: 0.1, aliases: ['硝酸铜溶液'] },
  'Cu(NO3)2:s': { density: 3.05, waterMiscible: true, colorHex: '#3b8fe0', solidMorphology: 'crystal', aliases: ['硝酸铜晶体'] },
  'NaClO': { density: 1.0, waterMiscible: true, colorHex: '#e8f6c8', defaultConcentrationM: 0.1, aliases: ['次氯酸钠溶液', '84消毒液'] },
  'Ca(ClO)2': { density: 1.0, waterMiscible: true, colorHex: '#f2f8df', defaultConcentrationM: 0.1, aliases: ['次氯酸钙溶液', '漂白粉溶液'] },
  'NaAlO2': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, aliases: ['偏铝酸钠溶液'] },
  'Na2SiO3': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, solubility25M: 2.0, aliases: ['硅酸钠溶液', '水玻璃'] },
  'Na2S': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, solubility25M: 2.0, aliases: ['硫化钠溶液'] },
  'Na2SO3': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, solubility25M: 1.4, aliases: ['亚硫酸钠溶液'] },
  'NaHSO3': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, aliases: ['亚硫酸氢钠溶液'] },
  'NaHSO4': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, aliases: ['硫酸氢钠溶液'] },
  'NaHS': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, aliases: ['硫氢化钠溶液'] },
  'Na2S2O3': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, aliases: ['硫代硫酸钠溶液', '大苏打', '海波'] },
  'KSCN': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, aliases: ['硫氰化钾溶液'] },
  'NH4Cl:s': { density: 1.53, waterMiscible: true, colorHex: '#ffffff', solidMorphology: 'crystal', dissolutionHeatKJPerMol: 14.8, solubility25M: 7.3, aliases: ['氯化铵', '氯化铵固体'] },
  'NH4NO3:s': { density: 1.72, waterMiscible: true, colorHex: '#ffffff', solidMorphology: 'crystal', dissolutionHeatKJPerMol: 25.7, solubility25M: 24, hazardTags: ['oxidizer', 'explosive'], aliases: ['硝酸铵', '硝铵'] },
  'NH4HCO3:s': { density: 1.59, waterMiscible: true, colorHex: '#ffffff', solidMorphology: 'powder', solubility25M: 2.2, aliases: ['碳酸氢铵', '碳铵'] },
  'KNO3:s': { density: 2.11, waterMiscible: true, colorHex: '#ffffff', solidMorphology: 'crystal', solubility25M: 3.8, dissolutionHeatKJPerMol: 34.9, hazardTags: ['oxidizer'], aliases: ['硝酸钾', '硝石'] },
  'KClO3:s': { density: 2.32, waterMiscible: true, colorHex: '#ffffff', solidMorphology: 'crystal', hazardTags: ['oxidizer', 'explosive'], solubility25M: 0.45, aliases: ['氯酸钾', '氯酸钾晶体'] },
  'KCl:s': { density: 1.98, waterMiscible: true, colorHex: '#ffffff', solidMorphology: 'crystal', solubility25M: 4.6, dissolutionHeatKJPerMol: 17.2, aliases: ['氯化钾', '氯化钾晶体'] },
  'NaNO3:s': { density: 2.26, waterMiscible: true, colorHex: '#ffffff', solidMorphology: 'crystal', solubility25M: 10.8, dissolutionHeatKJPerMol: 20.5, aliases: ['硝酸钠', '钠硝石'] },
  'Na2SO4:s': { density: 2.66, waterMiscible: true, colorHex: '#ffffff', solidMorphology: 'powder', solubility25M: 1.95, dissolutionHeatKJPerMol: -2.4, aliases: ['硫酸钠', '元明粉'] },
  'Na2SO3:s': { density: 2.63, waterMiscible: true, colorHex: '#ffffff', solidMorphology: 'crystal', solubility25M: 1.4, aliases: ['亚硫酸钠', '亚硫酸钠晶体'] },
  'Na2S:s': { density: 1.86, waterMiscible: true, colorHex: '#ffffff', solidMorphology: 'crystal', aliases: ['硫化钠', '硫化钠晶体'] },
  'Na2SiO3:s': { density: 2.4, waterMiscible: true, colorHex: '#ffffff', solidMorphology: 'powder', aliases: ['硅酸钠', '硅酸钠固体'] },
  'MgCl2:s': { density: 2.32, waterMiscible: true, colorHex: '#ffffff', solidMorphology: 'crystal', aliases: ['氯化镁', '氯化镁晶体'] },
  'CaSO4·2H2O': { density: 2.32, waterMiscible: false, colorHex: '#ffffff', solidMorphology: 'crystal', aliases: ['二水硫酸钙', '石膏', '生石膏'] },
  'CaSO4': { density: 2.96, waterMiscible: false, colorHex: '#ffffff', solidMorphology: 'powder', aliases: ['硫酸钙', '无水石膏'] },
  'BaCO3': { density: 4.43, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['碳酸钡'] },
  'CaF2': { density: 3.18, colorHex: '#ffffff', solidMorphology: 'powder', aliases: ['氟化钙', '萤石'] },
  'CuI': { density: 5.62, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['碘化亚铜', '白色碘化亚铜'] },
  'CdS': { density: 4.82, colorHex: '#ffdc11', solidMorphology: 'floc', aliases: ['硫化镉', '黄色硫化镉'] },
  'NiS': { density: 5.87, colorHex: '#333938', solidMorphology: 'floc', aliases: ['硫化镍'] },
  'Cr(OH)3': { density: 3.11, colorHex: '#659466', solidMorphology: 'floc', aliases: ['氢氧化铬', '灰绿色氢氧化铬'] },
  'Co(OH)2': { density: 3.6, colorHex: '#569edf', solidMorphology: 'floc', aliases: ['氢氧化钴', '蓝色氢氧化钴'] },
  'Ni(OH)2': { density: 4.15, colorHex: '#7dbb6c', solidMorphology: 'floc', aliases: ['氢氧化镍', '绿色氢氧化镍'] },
  'Ag2CrO4': { density: 5.63, colorHex: '#a13a27', solidMorphology: 'floc', aliases: ['铬酸银', '砖红色铬酸银'] },
  'BaCrO4': { density: 4.5, colorHex: '#ffe421', solidMorphology: 'floc', aliases: ['铬酸钡', '黄色铬酸钡'] },
  'Ag2CO3': { density: 6.08, colorHex: '#fce18f', solidMorphology: 'floc', aliases: ['碳酸银'] },
  'Ag2SO4': { density: 5.45, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['硫酸银'] },
  'PbSO4': { density: 6.29, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['硫酸铅'] },
  'PbCl2': { density: 5.85, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['氯化铅'] },
  'SrSO4': { density: 3.96, colorHex: '#ffffff', solidMorphology: 'floc', aliases: ['硫酸锶'] },
  'FeCl3:s': { density: 2.9, waterMiscible: true, colorHex: '#c47a2c', solidMorphology: 'crystal', aliases: ['氯化铁', '三氯化铁'] },
  'KCl': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, solubility25M: 4.6, aliases: ['氯化钾溶液'] },
  'NH4Cl': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, solubility25M: 7.3, aliases: ['氯化铵溶液'] },
  'NH4NO3': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, solubility25M: 24, aliases: ['硝酸铵溶液'] },
  'KNO3': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, solubility25M: 3.8, aliases: ['硝酸钾溶液'] },
  'NaNO3': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, solubility25M: 10.8, aliases: ['硝酸钠溶液'] },
  'Na2SO4': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, solubility25M: 1.95, aliases: ['硫酸钠溶液'] },
  'KClO3': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, solubility25M: 0.45, aliases: ['氯酸钾溶液'] },
  'MgCl2': { density: 1.0, waterMiscible: true, colorHex: '#ffffff', defaultConcentrationM: 0.1, solubility25M: 5.0, aliases: ['氯化镁溶液'] },
}

const NO_IONS = new Set([
  'H2O', 'H2O:g', 'H2O2', 'FeS2', 'Na2O', 'Na2O2', 'P2O5', 'Al2O3', 'SiO2', 'ZnO', 'CuO', 'Fe2O3',
  'Fe3O4', 'FeO', 'MnO2', 'MgO', 'CaO', 'K2O', 'BaO', 'Cu2O', 'HgO', 'Ag2O', 'CaCO3', 'BaCO3',
  'Ag2CO3', 'CuCO3', 'FeCO3', 'MnCO3', 'NiCO3', 'CoCO3', 'CdCO3', 'ZnCO3', 'Cu2(OH)2CO3',
  'Fe(OH)3', 'Fe(OH)2', 'Cu(OH)2', 'Mg(OH)2', 'Al(OH)3', 'Zn(OH)2', 'Pb(OH)2', 'Mn(OH)2',
  'Cr(OH)3', 'Co(OH)2', 'Ni(OH)2', 'AgCl', 'AgBr', 'AgI', 'Ag2S', 'Ag2CrO4', 'Ag3PO4', 'Ag2SO4',
  'BaSO4', 'BaSO3', 'BaCrO4', 'CaSO3', 'CaSO4', 'CaF2', 'Ca3(PO4)2', 'CaSiO3', 'FeS', 'CuS', 'Cu2S',
  'ZnS', 'PbS', 'PbI2', 'PbSO4', 'PbCl2', 'CuCl', 'CuI', 'CdS', 'NiS', 'SrSO4', 'H2SiO3', 'H2SiO3:aq',
  'H2S', 'H2S:aq', 'H2CO3', 'H2SO3', 'HClO', 'H2O:g', 'Al2S3', 'Mg3N2', 'Fe2O3·3H2O',
])

const CATION_VALENCES: Record<string, number[]> = {
  H: [1], Li: [1], Na: [1], K: [1], Rb: [1], Cs: [1], NH4: [1], Ag: [1],
  Ca: [2], Mg: [2], Ba: [2], Sr: [2], Ra: [2], Zn: [2], Cu: [1, 2], Fe: [2, 3],
  Pb: [2], Mn: [2], Co: [2], Ni: [2], Cd: [2], Sn: [2], Hg: [2], Al: [3],
  Cr: [3], La: [3], Ce: [3], Eu: [2, 3], Yb: [3], Ti: [3], Zr: [4],
}
const CATION_FORMULAS = Object.keys(CATION_VALENCES).sort((a, b) => b.length - a.length)
const ANION_CHARGES: Record<string, number[]> = {
  CH3COO: [1], C6H5COO: [1], C6H5O: [1], C17H35COO: [1], C6H11O7: [1], C2H5O: [1], HCOO: [1],
  HCO3: [1], CO3: [2], HSO4: [1], SO4: [2], HSO3: [1], SO3: [2], S2O3: [2], S4O6: [2],
  NO3: [1], NO2: [1], ClO4: [1], ClO3: [1], ClO: [1], OH: [1], MnO4: [1, 2], Cr2O7: [2],
  CrO4: [2], PO4: [3], HPO4: [2], H2PO4: [1], SiO3: [2], AlO2: [1], ZnO2: [2], SCN: [1],
  CN: [1], F: [1], Cl: [1], Br: [1], I: [1], S: [2, 1], HS: [1], C2O4: [2], BrO3: [1], IO3: [1], ClO2: [1],
}
const ANION_FORMULAS = Object.keys(ANION_CHARGES).sort((a, b) => b.length - a.length)

function matchAnion(rest: string): { formula: string; count: number; charges: number[] } | undefined {
  if (rest.startsWith('(')) {
    const close = rest.indexOf(')')
    if (close < 0) return undefined
    const inner = rest.slice(1, close)
    const tail = rest.slice(close + 1)
    if (tail !== '' && !/^\d+$/.test(tail)) return undefined
    const charges = ANION_CHARGES[inner]
    if (!charges) return undefined
    return { formula: inner, count: tail === '' ? 1 : Number(tail), charges }
  }
  for (const formula of ANION_FORMULAS) {
    if (rest.startsWith(formula)) {
      const tail = rest.slice(formula.length)
      if (tail === '') return { formula, count: 1, charges: ANION_CHARGES[formula] }
      if (/^\d+$/.test(tail)) return { formula, count: Number(tail), charges: ANION_CHARGES[formula] }
    }
  }
  return undefined
}

export function splitFormulaIons(id: string): { cation: string; cationCount: number; anion: string; anionCount: number; cationCharge: number; anionCharge: number } | undefined {
  let formula = id.split(':')[0].split('·')[0]
  if (!formula) return undefined
  for (const cat of CATION_FORMULAS) {
    let cationCount = 1
    let rest = ''
    if (formula.startsWith('(' + cat + ')')) {
      const tail = formula.slice(cat.length + 2)
      const m = tail.match(/^(\d+)/)
      cationCount = m ? Number(m[1]) : 1
      rest = m ? tail.slice(m[0].length) : tail
    } else if (formula.startsWith(cat)) {
      const after = formula.slice(cat.length)
      const m = after.match(/^(\d+)/)
      cationCount = m ? Number(m[1]) : 1
      rest = m ? after.slice(m[0].length) : after
      // For NH4 the trailing 4 belongs to the cation, not a count.
      if (cat === 'NH4' && formula.startsWith('NH4')) {
        rest = formula.slice(3)
        const m2 = rest.match(/^(\d+)/)
        cationCount = m2 ? Number(m2[1]) : 1
        rest = m2 ? rest.slice(m2[0].length) : rest
      }
    } else continue
    if (!rest) continue
    const an = matchAnion(rest)
    if (!an) continue
    for (const v of CATION_VALENCES[cat]) {
      if ((cationCount * v) % an.count !== 0) continue
      const zAn = (cationCount * v) / an.count
      if (!an.charges.includes(zAn)) continue
      return { cation: cat, cationCount, anion: an.formula, anionCount: an.count, cationCharge: v, anionCharge: zAn }
    }
  }
  return undefined
}

const ION_OVERRIDES: Record<string, Record<string, number>> = {
  'NH3·H2O': { 'NH4+': 1, 'OH-': 1 },
  'KAl(SO4)2': { 'K+': 1, 'Al3+': 1, 'SO4^2-': 2 },
  'Ag(NH3)2Cl': { 'Ag(NH3)2+': 1, 'Cl-': 1 },
  'Cu(NH3)4SO4': { 'Cu(NH3)4^2+': 1, 'SO4^2-': 1 },
  'Cu(NH3)4(OH)2': { 'Cu(NH3)4^2+': 1, 'OH-': 2 },
  'Ag(NH3)2OH': { 'Ag(NH3)2+': 1, 'OH-': 1 },
  'Zn(NH3)4(OH)2': { 'Zn(NH3)4^2+': 1, 'OH-': 2 },
  CH3COOH: { 'H+': 1, 'CH3COO-': 1 },
  HCOOH: { 'H+': 1, 'HCOO-': 1 },
  C6H5OH: { 'H+': 1, 'C6H5O-': 1 },
  C6H5COOH: { 'H+': 1, 'C6H5COO-': 1 },
  CH3COONa: { 'Na+': 1, 'CH3COO-': 1 },
  CH3COONH4: { 'NH4+': 1, 'CH3COO-': 1 },
  HCOONa: { 'Na+': 1, 'HCOO-': 1 },
  C6H5ONa: { 'Na+': 1, 'C6H5O-': 1 },
  C6H5COONa: { 'Na+': 1, 'C6H5COO-': 1 },
  C17H35COONa: { 'Na+': 1, 'C17H35COO-': 1 },
  C2H5ONa: { 'Na+': 1, 'C2H5O-': 1 },
  C6H12O7: { 'H+': 1, 'C6H11O7-': 1 },
  C6H15NO7: { 'NH4+': 1, 'C6H11O7-': 1 },
}

function deriveIons(id: string, spec: Partial<SpeciesSpec>): Record<string, number> | undefined {
  if (ION_OVERRIDES[id]) return ION_OVERRIDES[id]
  if (NO_IONS.has(id)) return undefined
  if (spec.phase === 'g' || spec.phase === 'org') return undefined
  if (spec.pKa && spec.pKa.length > 0 && !id.startsWith('H')) return undefined
  const split = splitFormulaIons(id)
  if (!split) return undefined
  const catKey = split.cation + (split.cationCharge > 1 ? String(split.cationCharge) : '') + '+'
  const anKey = split.anion + (split.anionCharge > 1 ? '^' + split.anionCharge : '') + '-'
  return { [catKey]: split.cationCount, [anKey]: split.anionCount }
}

const HAZARD_BY_ID: Record<string, HazardTag[]> = {
  CO: ['toxic-gas', 'flammable'], Cl2: ['toxic-gas', 'oxidizer'], SO2: ['toxic-gas'], NH3: ['toxic-gas'],
  NO: ['toxic-gas'], NO2: ['toxic-gas'], N2O4: ['toxic-gas'], 'HCl:g': ['toxic-gas', 'corrosive'],
  H2S: ['toxic-gas'], SO3: ['toxic-gas', 'corrosive'], O3: ['toxic-gas', 'oxidizer'],
  'Cl2:aq': ['toxic-gas', 'oxidizer'], 'Br2:aq': ['toxic-gas', 'oxidizer'], Br2: ['corrosive', 'toxic-gas', 'oxidizer'],
  H2: ['flammable'], CH4: ['flammable'], 'HNO3:conc': ['corrosive', 'oxidizer', 'toxic-gas'],
  'H2SO4:conc': ['corrosive', 'oxidizer'], 'HCl:conc': ['corrosive', 'toxic-gas'], 'NaOH:s': ['corrosive'],
  KMnO4: ['oxidizer'], 'KMnO4:s': ['oxidizer'], K2Cr2O7: ['oxidizer', 'toxic-gas'], KClO3: ['oxidizer'],
  'KClO3:s': ['oxidizer', 'explosive'], Na2O2: ['oxidizer', 'corrosive'], H2O2: ['oxidizer', 'corrosive'],
  AgNO3: ['corrosive'], 'AgNO3:s': ['corrosive'], 'NH4NO3:s': ['oxidizer', 'explosive'],
  'KNO3:s': ['oxidizer'], C6H6: ['flammable', 'toxic-gas'], C6H5OH: ['toxic-gas', 'corrosive'],
}

const MOLAR_OVERRIDES: Record<string, number> = {
  starch: 162.14, protein: 10000, oil: 891.5, 'starch-I2': 415.9, 'I2:CCl4': 253.81, 'Br2:CCl4': 159.81,
}

const ABSORPTIVITY_OVERRIDES: Record<string, number> = {
  KMnO4: 2200, 'KMnO4:s': 0, K2Cr2O7: 3000, K2CrO4: 1800, Na2CrO4: 1800, Na2Cr2O7: 2500,
  CuSO4: 12, CuCl2: 12, 'Cu(NO3)2': 10, 'Fe(SCN)3': 4500, 'Cu(NH3)4SO4': 60, 'Cu(NH3)4(OH)2': 60,
  'I2:aq': 750, 'I2:CCl4': 850, 'Br2:aq': 100, 'Br2:CCl4': 120, 'Cl2:aq': 2, 'FeCl3': 20,
  'Fe2(SO4)3': 20, 'K2MnO4': 300, 'Fe(C6H5O)6': 3500, 'starch-I2': 1200, 'CrCl3': 15, 'NiSO4': 8,
  CoCl2: 30, NiCl2: 10, 'CuSO4·5H2O': 12,
}

const FORMULA_ALIASES: Record<string, string[]> = {
  H2O: ['水'], 'H2O2': ['双氧水'], CH3COOH: ['醋酸', 'C2H4O2'], C2H5OH: ['酒精', 'C2H6O'],
  NaCl: ['食盐'], Na2CO3: ['纯碱', '苏打', '饱和碳酸钠'], NaHCO3: ['小苏打'], CaO: ['生石灰'],
  'Ca(OH)2:s': ['熟石灰'], CO2: ['二氧化碳'], NH3: ['氨气'], KMnO4: ['高锰酸钾'], C6H6: ['苯'],
  C6H5OH: ['苯酚', 'C6H6O'], C2H4: ['乙烯'], C2H2: ['乙炔'], CH4: ['甲烷'], I2: ['碘'], Br2: ['液溴'],
  Cl2: ['氯气'], H2SO4: ['硫酸'], HNO3: ['硝酸'], HCl: ['盐酸'], NaOH: ['氢氧化钠'],
  'Ag(NH3)2OH': ['银氨溶液'], 'Cu(OH)2': ['新制氢氧化铜'], 'I2:aq': ['碘水'], CH3CHO: ['C2H4O'],
  CH3COOC2H5: ['C4H8O2'], CH3COCH3: ['C3H6O'], CH3OH: ['CH4O'], HCOOH: ['CH2O2'],
  C12H22O11: ['C12H22O11'], C2H5Br: ['C2H5Br'], HCHO: ['CH2O'], C6H5NH2: ['C6H7N'],
  C6H5NO2: ['C6H5NO2'], C6H5COOH: ['C7H6O2'], C6H5Br: ['C6H5Br'], 'C3H5(OH)3': ['C3H8O3'],
  HOCH2CH2OH: ['C2H6O2'], 'C2H5OC2H5': ['C4H10O'], CHCl3: ['CHCl3'], CH2Cl2: ['CH2Cl2'],
  C2H5Cl: ['C2H5Cl'], 'CuSO4·5H2O': ['CuSO4·5H2O'], CaC2: ['CaC2'], C17H35COOH: ['C18H36O2'],
  'C2H4Br2': ['C2H4Br2'], C2H6: ['C2H6'], C6H12O6: ['C6H12O6'], protein: ['protein'], starch: ['starch'],
}

function stageDefault(phase: Phase, group: string, extra?: RawExtra): SpeciesSpec['stages'] {
  if (extra?.stages) return extra.stages
  if (group === '有机物') return phase === 's' ? ['高中选修'] : ['高中必修', '高中选修']
  if (group === '固体' || group === '氧化物') return ['初中', '高中必修']
  return ['初中', '高中必修']
}

function buildRaw(): { base: Map<string, RawExtra & { legacyColor?: string }>; orderedIds: string[] } {
  const base = new Map<string, RawExtra & { legacyColor?: string }>()
  for (const c of LEGACY_SPECIES) {
    const id = c.id
    let group = c.group
    if (['Cl2:aq', 'Br2:aq', 'I2:aq', 'O3:aq', 'H2S:aq'].includes(id)) group = '溶液'
    base.set(id, {
      id,
      name: c.name,
      phase: c.phase as Phase,
      group,
      legacyColor: c.color || undefined,
    })
  }
  for (const extra of EXTRA_SPECIES) {
    const existing = base.get(extra.id)
    base.set(extra.id, { ...(existing ?? {}), ...extra, legacyColor: existing?.legacyColor })
  }
  for (const [id, override] of Object.entries(OVERRIDES)) {
    const existing = base.get(id)
    if (!existing) continue
    base.set(id, { ...existing, ...override, aliases: override.aliases ?? existing.aliases, legacyColor: existing.legacyColor })
  }
  return { base, orderedIds: [...base.keys()] }
}

export function ionChargeValue(key: string): number {
  const caret = key.match(/\^(\d+)([+-])$/)
  if (caret) return (caret[2] === '+' ? 1 : -1) * Number(caret[1])
  if (key.endsWith('+')) {
    const body = key.slice(0, -1)
    const single = body.match(/^([A-Z][a-z]?)(\d+)$/)
    if (single) return Number(single[2])
    return 1
  }
  if (key.endsWith('-')) return -1
  return 0
}

function speciesChargeFromIons(ions: Record<string, number> | undefined): number {
  if (!ions) return 0
  let total = 0
  for (const [key, count] of Object.entries(ions)) total += ionChargeValue(key) * count
  return total
}

function buildSpecies(): Record<string, CoreSpeciesSpec> {
  const { base, orderedIds } = buildRaw()
  const out: Record<string, CoreSpeciesSpec> = {}
  for (const id of orderedIds) {
    const raw = base.get(id)!
    const cleanId = id.split(':')[0]
    const formula = raw.formula ?? formatChemicalFormula(cleanId)
    const elementFormula = raw.elementFormula ?? cleanId
    let molarMass = raw.molarMass
    if (!molarMass) {
      molarMass = calcMolarMass(cleanId)
    }
    if (!molarMass || !Number.isFinite(molarMass) || molarMass <= 0) molarMass = MOLAR_OVERRIDES[id] ?? 1
    const isGas = raw.phase === 'g'
    const isSolid = raw.phase === 's'
    const isAq = raw.phase === 'aq'
    const defaultColor = raw.colorHex ?? raw.legacyColor ?? (isSolid ? '#e9e9e6' : isGas ? '#ffffff' : '#ffffff')
    if (!defaultColor.startsWith('#')) {
      // legacy solid default color fallback
    }
    const density = raw.density ?? (isAq ? 1.0 : raw.phase === 'l' ? (id === 'Br2' ? 3.102 : 1.0) : isSolid ? 2.5 : undefined)
    const defaultConcentrationM = raw.defaultConcentrationM ?? (isAq || raw.phase === 'l' || raw.phase === 'org' ? (isAq ? 0.1 : undefined) : undefined)
    const pinyin = toPinyin(raw.name)
    const aliases = [...new Set([...(raw.aliases ?? []), ...(FORMULA_ALIASES[id] ?? []), formula, elementFormula, id])]
    const hazardTags = raw.hazardTags ?? HAZARD_BY_ID[id] ?? (isAq && id.includes('conc') ? ['corrosive'] : undefined)
    const functionalGroups = raw.functionalGroups
    const species: SpeciesSpec = {
      id,
      formula,
      name: raw.name,
      pinyin,
      pinyinInitials: toPinyinInitials(raw.name),
      aliases,
      molarMass: Math.round(molarMass * 1000) / 1000,
      phase: raw.phase,
      group: raw.group,
      ...(density !== undefined ? { density } : {}),
      ...(raw.boilingPoint !== undefined ? { boilingPoint: raw.boilingPoint } : {}),
      ...(raw.meltingPoint !== undefined ? { meltingPoint: raw.meltingPoint } : {}),
      ...(raw.vaporPressure25 !== undefined ? { vaporPressure25: raw.vaporPressure25 } : {}),
      waterMiscible: raw.waterMiscible ?? (isAq ? true : false),
      colorHex: defaultColor,
      molarAbsorptivity: raw.molarAbsorptivity ?? ABSORPTIVITY_OVERRIDES[id] ?? 0,
      ...(raw.solidMorphology ? { solidMorphology: raw.solidMorphology } : isSolid ? { solidMorphology: 'powder' as SolidMorphology } : {}),
      ...(raw.pKa ? { pKa: raw.pKa } : {}),
      ...(raw.pKb ? { pKb: raw.pKb } : {}),
      ...(raw.lightSensitive ? { lightSensitive: true } : {}),
      ...(hazardTags && hazardTags.length ? { hazardTags } : {}),
      ...(defaultConcentrationM !== undefined ? { defaultConcentrationM } : {}),
      ...(raw.solubility25M !== undefined ? { solubility25M: raw.solubility25M } : {}),
      ...(raw.dissolutionHeatKJPerMol !== undefined ? { dissolutionHeatKJPerMol: raw.dissolutionHeatKJPerMol } : {}),
      ...(raw.partitionKD !== undefined ? { partitionKD: raw.partitionKD } : {}),
      stages: stageDefault(raw.phase, raw.group ?? '', raw.id.startsWith('starch') ? { ...raw, stages: raw.stages } : undefined),
      ...(functionalGroups ? { functionalGroups } : {}),
      elementFormula,
    }
    const ions = deriveIons(id, species)
    if (ions && Object.keys(ions).length) species.ions = ions
    out[id] = { ...species, charge: speciesChargeFromIons(species.ions) }
  }
  return out
}

export const SPECIES: Record<string, CoreSpeciesSpec> = buildSpecies()

export const ALL_SPECIES: CoreSpeciesSpec[] = Object.values(SPECIES)

/** Core organic species and their supporting reagents (Design Doc 01 §6.2). */
export const ORGANIC_SPECIES: CoreSpeciesSpec[] = ORGANIC_CORE_IDS.map((id) => SPECIES[id]).filter(Boolean)

export function getSpecies(id: string): CoreSpeciesSpec | undefined {
  return SPECIES[id]
}

/** Register species contributed by an installed plugin pack; they become visible to all lookups. */
export function registerInstalledSpecies(specs: readonly CoreSpeciesSpec[]): void {
  for (const raw of specs) {
    if (!raw?.id || SPECIES[raw.id]) continue
    const spec: CoreSpeciesSpec = {
      ...raw,
      pinyin: raw.pinyin || toPinyin(raw.name),
      pinyinInitials: raw.pinyinInitials ?? toPinyinInitials(raw.name),
    }
    SPECIES[spec.id] = spec
    ALL_SPECIES.push(spec)
  }
}

export function unregisterInstalledSpecies(ids: readonly string[]): void {
  for (const id of ids) {
    delete SPECIES[id]
    const index = ALL_SPECIES.findIndex((s) => s.id === id)
    if (index >= 0) ALL_SPECIES.splice(index, 1)
  }
}

export function allSpecies(): CoreSpeciesSpec[] {
  return ALL_SPECIES
}

export function molarMassOf(id: string): number {
  return SPECIES[id]?.molarMass ?? 0
}

export function ionsOf(id: string): Record<string, number> {
  return SPECIES[id]?.ions ?? {}
}

export function resolveSpeciesId(input: string): string | undefined {
  if (SPECIES[input]) return input
  const q = input.trim().toLowerCase()
  if (!q) return undefined
  const results = searchSpecies(input)
  return results[0]?.id
}

export function normalizeIonKey(ion: string): string {
  let s = ion.trim()
  s = s.replace(/[⁺]/g, '+').replace(/[⁻−–]/g, '-').replace(/²/g, '2').replace(/³/g, '3').replace(/¹/g, '1')
  s = s.replace(/\s+/g, '')
  const caret = s.match(/^([A-Za-z0-9()]+)\^(\d*)([+-])$/)
  if (caret) {
    const charge = Number(caret[2] || 1)
    return caret[1] + (charge > 1 ? '^' + charge : '') + caret[3]
  }
  if (s.endsWith('+')) {
    const body = s.slice(0, -1)
    const single = body.match(/^([A-Z][a-z]?)(\d+)$/)
    if (single) return single[1] + (Number(single[2]) > 1 ? single[2] : '') + '+'
    return body + '+'
  }
  if (s.endsWith('-')) {
    const body = s.slice(0, -1)
    const trailing = body.match(/^(.*\d)(\d)$/)
    if (trailing) return trailing[1] + '^' + trailing[2] + '-'
    return body + '-'
  }
  return s
}

function matchesIon(spec: SpeciesSpec, ion: string): boolean {
  const requested = normalizeIonKey(ion)
  const requestedBase = requested.replace(/\^?\d*[+-]$/, '')
  const neutralQuery = !/[+-]$/.test(requested)
  for (const key of Object.keys(spec.ions ?? {})) {
    const normalized = normalizeIonKey(key)
    if (normalized === requested) return true
    if (neutralQuery && normalized.replace(/\^?\d*[+-]$/, '') === requestedBase) return true
  }
  return false
}

export function speciesByIon(ion: string): CoreSpeciesSpec[] {
  return ALL_SPECIES.filter((s) => matchesIon(s, ion))
}

export function speciesByGroup(fg: string): CoreSpeciesSpec[] {
  const q = fg.trim().toLowerCase()
  return ALL_SPECIES.filter(
    (s) => s.group === fg || (s.functionalGroups ?? []).some((g) => g === fg || g.toLowerCase().includes(q)),
  )
}

function normalizeFormulaQuery(s: string): string {
  return s
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (c) => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(c)))
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => String('⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c)))
    .replace(/[⁺⁻]/g, '')
    .replace(/\s+/g, '')
    .toLowerCase()
}

export function searchSpecies(query: string, opts: SpeciesSearchOptions = {}): CoreSpeciesSpec[] {
  const qRaw = (query ?? '').trim()
  const q = qRaw.toLowerCase()
  const hasCjk = /[\u4e00-\u9fff]/.test(qRaw)
  const qPinyin = hasCjk ? toPinyin(qRaw) : qRaw.replace(/[^a-z0-9]/g, '').toLowerCase()
  const qInitials = hasCjk ? '' : qRaw.replace(/[^a-z]/g, '').toLowerCase()
  const qFormula = normalizeFormulaQuery(qRaw)
  let list = ALL_SPECIES
  if (opts.group) list = list.filter((s) => s.group === opts.group || (s.functionalGroups ?? []).includes(opts.group!))
  if (opts.stage) list = list.filter((s) => (s.stages ?? []).includes(opts.stage!))
  if (opts.ion) list = list.filter((s) => matchesIon(s, opts.ion!))
  if (!q) return opts.limit ? list.slice(0, opts.limit) : list
  const scored: { spec: CoreSpeciesSpec; score: number }[] = []
  for (const spec of list) {
    let score = 0
    const names = [spec.name, ...(spec.aliases ?? [])]
    for (const n of names) {
      const nl = n.toLowerCase()
      if (nl === q) score = Math.max(score, 100)
      else if (nl.includes(q) || (!hasCjk && toPinyin(n).includes(q))) score = Math.max(score, 70)
    }
    if (spec.formula.toLowerCase() === q || normalizeFormulaQuery(spec.elementFormula ?? '') === qFormula) score = Math.max(score, 95)
    else if (normalizeFormulaQuery(spec.formula).includes(qFormula) || normalizeFormulaQuery(spec.elementFormula ?? '').includes(qFormula)) score = Math.max(score, 60)
    if (spec.pinyin === qPinyin || (spec.pinyin && qPinyin && spec.pinyin.startsWith(qPinyin))) score = Math.max(score, 85)
    else if (qPinyin && spec.pinyin.includes(qPinyin)) score = Math.max(score, 65)
    if (spec.pinyinInitials && qInitials && (spec.pinyinInitials === qInitials || spec.pinyinInitials.startsWith(qInitials))) score = Math.max(score, 80)
    const aliasPinyin = (spec.aliases ?? []).map((a) => toPinyin(a))
    if (qPinyin && aliasPinyin.some((p) => p.startsWith(qPinyin))) score = Math.max(score, 75)
    if (spec.id.toLowerCase() === q) score = Math.max(score, 99)
    else if (spec.id.toLowerCase().includes(q)) score = Math.max(score, 55)
    for (const fg of spec.functionalGroups ?? []) {
      if (fg === qRaw || fg.includes(qRaw)) score = Math.max(score, 68)
    }
    if (spec.group && spec.group === qRaw) score = Math.max(score, 50)
    if (matchesIon(spec, qRaw)) score = Math.max(score, 72)
    // avoid formula noise for short non-formula queries
    if (score > 0) scored.push({ spec, score })
  }
  scored.sort((a, b) => b.score - a.score || a.spec.id.localeCompare(b.spec.id))
  const results = scored.map((x) => x.spec)
  return opts.limit ? results.slice(0, opts.limit) : results
}

/** Highest useful aqueous concentration (mol/L): saturation limit for aqueous solutions, Infinity if miscible. */
export function saturationLimitM(id: string): number {
  const s = SPECIES[id]
  if (!s) return Infinity
  if (s.phase !== 'aq') return Infinity
  if (s.solubility25M !== undefined) return s.solubility25M
  if (s.waterMiscible) return Infinity
  if (s.pKa || s.pKb) return Infinity
  return Infinity
}

/** Standard stock molarities for the core laboratory reagents. */
export const DEFAULT_CONCENTRATIONS: Record<string, number> = Object.fromEntries(
  ALL_SPECIES.filter((s) => s.defaultConcentrationM !== undefined).map((s) => [s.id, s.defaultConcentrationM as number]),
)

/** Saturation concentration at 25 C (mol/L) for aqueous species that have a defined solubility. */
export const SATURATION_CONCENTRATIONS: Record<string, number> = Object.fromEntries(
  ALL_SPECIES.filter((s) => s.solubility25M !== undefined).map((s) => [s.id, s.solubility25M as number]),
)

export function chargeOf(id: string): number {
  return SPECIES[id]?.charge ?? 0
}

export function defaultConcentrationOf(id: string): number {
  const s = SPECIES[id]
  if (!s) return 0.1
  const d = s.defaultConcentrationM ?? 0.1
  const limit = saturationLimitM(id)
  return Math.min(d, limit)
}

export interface SpeciesAudit {
  total: number
  legacy: number
  organicCore: number
  missingFields: { id: string; fields: string[] }[]
  overSaturated: { id: string; defaultM: number; limitM: number }[]
  misclassified: string[]
}

export function auditSpecies(): SpeciesAudit {
  const missingFields: SpeciesAudit['missingFields'] = []
  for (const s of ALL_SPECIES) {
    const fields: string[] = []
    if (!s.pinyin) fields.push('pinyin')
    if (!s.colorHex) fields.push('colorHex')
    if (s.density === undefined && s.phase !== 'g') fields.push('density')
    if (s.defaultConcentrationM === undefined && (s.phase === 'aq' || s.phase === 'l')) fields.push('defaultConcentrationM')
    if (fields.length) missingFields.push({ id: s.id, fields })
  }
  const overSaturated = ALL_SPECIES.filter(
    (s) => s.phase === 'aq' && s.solubility25M !== undefined && (s.defaultConcentrationM ?? 0) > s.solubility25M + 1e-9,
  ).map((s) => ({ id: s.id, defaultM: s.defaultConcentrationM ?? 0, limitM: s.solubility25M ?? 0 }))
  const misclassified = Object.keys(SPECIES).filter((id) => ['Cl2:aq', 'Br2:aq', 'I2:aq', 'O3:aq'].includes(id) && SPECIES[id].group === '盐')
  return {
    total: ALL_SPECIES.length,
    legacy: LEGACY_SPECIES.length,
    organicCore: ORGANIC_SPECIES.length,
    missingFields,
    overSaturated,
    misclassified,
  }
}

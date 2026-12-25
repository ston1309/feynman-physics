import argparse
import html
import json
import re
import shutil
import zipfile
from dataclasses import dataclass
from pathlib import Path

import fitz
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps


ROOT = Path(__file__).resolve().parents[1]
PDF_PATH = Path(
    r"D:/BaiduNetdiskDownload/物理合集/L【老谭】物理/老谭物理大招课/"
    r"老谭爆改物理/2026版老谭大招笔记初中物理.pdf"
)
OCR_PATH = ROOT / "tmp/pdf_review/ocr_pages.jsonl"
OUT_DIR = ROOT / "output/physics_cards"


CHAPTERS = [
    ("初二上", "声光热、机械运动、质量密度", "01_测量与运动的描述", 1, [
        (1, "长度和时间的测量", 154),
        (3, "运动的描述", 628),
    ]),
    ("初二上", "声光热、机械运动、质量密度", "02_速度计算与平均速度", 5, [
        (5, "运动的快慢", 154),
        (7, "速度的综合计算", 562),
        (8, "平均速度的测量", 258),
    ]),
    ("初二上", "声光热、机械运动、质量密度", "03_声现象", 9, [
        (9, "声音的产生与传播", 156),
        (10, "声音的特性与应用", 438),
        (11, "声音的特性", 120),
    ]),
    ("初二上", "声光热、机械运动、质量密度", "04_物态变化一", 13, [
        (13, "温度", 151),
        (14, "熔化与凝固", 426),
    ]),
    ("初二上", "声光热、机械运动、质量密度", "05_物态变化二", 16, [
        (16, "汽化和液化", 154),
        (18, "升华与凝华", 392),
    ]),
    ("初二上", "声光热、机械运动、质量密度", "06_光的直传和反射", 19, [
        (19, "光的直线传播", 153),
        (21, "光的反射", 458),
    ]),
    ("初二上", "声光热、机械运动、质量密度", "07_期中复习专题", 23, [
        (24, "选择易错集锦", 124),
        (25, "实验易错集锦", 121),
        (26, "计算易错集锦", 122),
    ]),
    ("初二上", "声光热、机械运动、质量密度", "08_平面镜成像", 27, [
        (27, "平面镜成像特点", 156),
        (29, "平面镜成像作图", 118),
    ]),
    ("初二上", "声光热、机械运动、质量密度", "09_光的折射和色散", 30, [
        (30, "光的折射", 157),
        (31, "光的色散", 528),
    ]),
    ("初二上", "声光热、机械运动、质量密度", "10_透镜成像一", 33, [
        (33, "透镜", 152),
        (35, "凹透镜成像规律", 562),
    ]),
    ("初二上", "声光热、机械运动、质量密度", "11_透镜成像二", 37, [
        (37, "凸透镜成像规律及应用", 153),
        (39, "眼睛和眼镜", 698),
    ]),
    ("初二上", "声光热、机械运动、质量密度", "12_质量和密度初步", 41, [
        (41, "质量及其测量", 156),
        (43, "密度初步", 663),
    ]),
    ("初二上", "声光热、机械运动、质量密度", "13_密度综合计算", 46, [
        (46, "等值计算", 154),
        (47, "空心球问题", 596),
        (48, "平均密度计算", 662),
    ]),
    ("初二上", "声光热、机械运动、质量密度", "14_测量物质的密度", 50, [
        (50, "有天平、有量筒测密度", 153),
        (52, "有天平、无量筒测密度", 527),
    ]),
    ("初二下", "力学", "15_力的特点及弹力重力", 54, [
        (54, "力", 196),
        (56, "弹力", 129),
        (60, "重力≠吸引力", 129),
    ]),
    ("初二下", "力学", "16_牛顿第一定律", 62, [
        (62, "牛顿第一定律与惯性", 199),
        (66, "合力", 132),
        (67, "平衡状态与平衡力", 127),
    ]),
    ("初二下", "力学", "17_摩擦力与受力分析", 69, [
        (69, "摩擦力", 198),
        (71, "受力分析", 128),
    ]),
    ("初二下", "力学", "18_固体压强", 74, [
        (74, "压强", 198),
        (76, "固体压强复杂计算", 658),
    ]),
    ("初二下", "力学", "19_液体压强", 79, [
        (79, "液体压强", 78),
        (81, "液体压强复杂计算", 78),
        (82, "连通器", 78),
    ]),
    ("初二下", "力学", "20_大气压强及流体压强", 83, [
        (83, "大气压强", 105),
        (87, "流体压强与流速的关系", 391),
    ]),
    ("初二下", "力学", "21_浮力基础", 88, [
        (88, "浮力基础", 80),
        (93, "浮力的计算方法", 78),
    ]),
    ("初二下", "力学", "22_沉浮条件及应用", 95, [
        (95, "浮沉条件", 91),
        (97, "浮沉条件的两个推论", 87),
        (98, "浮力的应用", 610),
    ]),
    ("初二下", "力学", "23_浮力压强综合", 100, [
        (100, "浮力压强综合分析", 89),
        (101, "浮力压强的综合计算", 86),
    ]),
    ("初二下", "力学", "24_功和功率", 103, [
        (103, "功", 84),
        (106, "功率", 88),
    ]),
    ("初二下", "力学", "25_机械能", 107, [
        (107, "动能和势能", 92),
        (110, "机械能", 325),
    ]),
    ("初二下", "力学", "26_杠杆", 114, [
        (114, "杠杆的要素", 92),
        (116, "杠杆的平衡条件", 85),
    ]),
    ("初二下", "力学", "27_滑轮", 121, [
        (121, "定滑轮和动滑轮的工作特点", 88),
        (123, "滑轮组", 89),
    ]),
    ("初二下", "力学", "28_机械效率", 125, [
        (125, "机械效率基础", 90),
        (126, "测量滑轮组的机械效率", 88),
        (127, "机械效率计算", 350),
    ]),
    ("初三", "内能、电学、磁学", "29_分子动理论与内能", 129, [
        (129, "分子动理论", 100),
        (131, "内能", 100),
    ]),
    ("初三", "内能、电学、磁学", "30_比热容和热机", 134, [
        (134, "比热容", 98),
        (137, "热机", 103),
    ]),
    ("初三", "内能、电学、磁学", "31_电荷及电路", 139, [
        (139, "电荷与电路", 103),
        (141, "电路识别与设计", 102),
    ]),
    ("初三", "内能、电学、磁学", "32_电流和电压", 145, [
        (145, "电流表和电压表的使用", 101),
        (150, "串并联电路的电流、电压规律", 103),
    ]),
    ("初三", "内能、电学、磁学", "33_电阻及电路故障", 151, [
        (151, "电阻", 102),
        (153, "电路故障", 101),
    ]),
    ("初三", "内能、电学、磁学", "34_欧姆定律基础", 155, [
        (155, "电流与电压、电阻的关系", 103),
        (158, "等效电阻", 103),
    ]),
    ("初三", "内能、电学、磁学", "35_欧姆定律计算一", 160, [
        (160, "比例计算", 105),
        (161, "动态电路", 102),
    ]),
    ("初三", "内能、电学、磁学", "36_欧姆定律计算二", 163, [
        (163, "多状态电路分析与计算", 105),
        (164, "欧姆定律图像计算", 103),
        (167, "范围极值问题", 102),
    ]),
    ("初三", "内能、电学、磁学", "37_电阻的测量与综合实验", 169, [
        (169, "常规测量方法", 104),
        (169, "特殊测量方法", 577),
        (172, "欧姆定律综合实验", 472),
    ]),
    ("初三", "内能、电学、磁学", "38_电功和电功率", 173, [
        (173, "电功与电功率", 101),
        (176, "额定功率与实际功率", 101),
        (177, "串并联电路中电功率计算", 382),
    ]),
    ("初三", "内能、电学、磁学", "39_电功率计算", 179, [
        (179, "动态电路中的电功率分析", 104),
        (180, "电功率的范围极值计算", 108),
        (182, "电功率的图像问题", 104),
    ]),
    ("初三", "内能、电学、磁学", "40_电功率测量", 183, [
        (183, "伏安法测电功率", 102),
        (185, "特殊方法测电功率", 105),
    ]),
    ("初三", "内能、电学、磁学", "41_焦耳定律", 188, [
        (188, "焦耳定律探究实验", 101),
        (190, "焦耳定律计算", 101),
    ]),
    ("初三", "内能、电学、磁学", "42_家庭电路和安全用电", 192, [
        (192, "家庭电路", 106),
        (196, "家庭电路故障分析", 103),
        (199, "安全用电", 99),
    ]),
    ("初三", "内能、电学、磁学", "43_电与磁一", 200, [
        (200, "磁现象基本概念", 102),
        (203, "电流的磁效应", 103),
    ]),
    ("初三", "内能、电学、磁学", "44_电与磁二", 205, [
        (205, "电生磁", 101),
        (208, "电磁感应及应用", 103),
    ]),
]


@dataclass
class Segment:
    chapter: int
    target_title: str
    title: str
    start_page: int
    start_y: float
    end_page: int
    end_y: float
    order: int


def load_rows():
    with OCR_PATH.open(encoding="utf-8") as f:
        return {row["printed_page"]: row for row in map(json.loads, f)}


def center_y(item):
    return sum(point[1] for point in item["box"]) / 4


def left_x(item):
    return min(point[0] for point in item["box"])


def normalize_heading(text):
    text = re.sub(r"^[\s★☆●■◆【\[]+", "", text.strip())
    text = re.sub(r"^(?:装|★)", "", text)
    return text.replace(" ", "")


def actual_target_y(rows, page, approx):
    candidates = []
    for item in rows[page]["items"]:
        y = center_y(item)
        text = normalize_heading(item["text"])
        if abs(y - approx) <= 16 and re.search(r"[目标日国同装]|目[林栋际=]", text):
            candidates.append((abs(y - approx), y))
    if candidates:
        return min(candidates)[1]
    return float(approx)


def iter_items(rows, start_page, start_y, end_page=None, end_y=None, after=30):
    max_page = end_page if end_page is not None else len(rows) + 2
    for page in range(start_page, min(max_page, len(rows)) + 1):
        for item in rows[page]["items"]:
            y = center_y(item)
            if page == start_page and y < start_y + after:
                continue
            if end_page is not None:
                if page > end_page or (page == end_page and y >= end_y - 18):
                    continue
            yield page, item


def is_point_heading(text):
    text = normalize_heading(text)
    if len(text) > 48:
        return False
    if text.startswith(("实验考点", "问题考点", "补充知识及考点")):
        return False
    return bool(re.match(r"^考[点、.》]", text))


def is_number_heading(item, target_x):
    text = normalize_heading(item["text"])
    if len(text) > 42 or left_x(item) > target_x + 34:
        return False
    return bool(re.match(r"^(?:[1-9]|十?[一二三四五六七八九]?)[.、．，,]", text))


def outline_style(text):
    text = normalize_heading(text)
    if re.match(r"^[一二三四五六七八九十]+[、.．，,]", text):
        return "chinese"
    if re.match(r"^[1-9][.、．，,]", text):
        return "arabic"
    return None


def plausible_title(text, target_title, is_target):
    if is_target:
        return True
    title = clean_title(text, target_title, False)
    if len(title) < 2:
        return False
    if not re.search(r"[\u4e00-\u9fff]{2}", title):
        return False
    if re.match(r"^[，。；：、,.;:]", title):
        return False
    if len(title) > 18 and re.search(r"[，。；？?!]", title):
        return False
    if re.match(r"^(?:当|若|如果|如|已知|可以|能够|通过|再把|然后|其中)", title):
        return False
    if re.search(r"(?:等于|可得|解得|表达式为|所以|因此)", title):
        return False
    if re.search(r"[=≈]", title):
        return False
    return True


def find_boundary_page_y(rows, page, approx):
    return actual_target_y(rows, page, approx)


def build_segments(rows):
    segments = []
    order = 0
    for chapter_idx, (_, _, _, _, targets) in enumerate(CHAPTERS, start=1):
        for target_idx, (page, target_title, approx_y) in enumerate(targets):
            target_y = actual_target_y(rows, page, approx_y)
            if target_idx + 1 < len(targets):
                end_page = targets[target_idx + 1][0]
                end_y = actual_target_y(
                    rows, end_page, targets[target_idx + 1][2]
                )
            elif chapter_idx < len(CHAPTERS):
                end_page = CHAPTERS[chapter_idx][3]
                end_y = 0
            else:
                end_page = None
                end_y = None

            scan_end_page = end_page if end_page is not None else max(rows) + 1
            scan_end_y = end_y if end_y is not None else 10_000
            child_points = []
            for p, item in iter_items(
                rows, page, target_y, scan_end_page, scan_end_y, after=35
            ):
                if is_point_heading(item["text"]) and plausible_title(
                    item["text"], target_title, False
                ):
                    child_points.append((p, center_y(item), item["text"]))

            if child_points:
                anchors = [(page, target_y, target_title, True)]
                for p, y, text in child_points:
                    if y < target_y + 78 and p == page:
                        anchors[0] = (page, target_y, text, True)
                    elif p != anchors[-1][0] or y - anchors[-1][1] >= 100:
                        anchors.append((p, y, text, False))
            else:
                target_left = 100
                for item in rows[page]["items"]:
                    if abs(center_y(item) - target_y) < 12:
                        target_left = left_x(item)
                        break
                numbered = []
                for p, item in iter_items(
                    rows, page, target_y, scan_end_page, scan_end_y, after=35
                ):
                    if not is_number_heading(item, target_left):
                        continue
                    title = item["text"]
                    if plausible_title(title, target_title, False):
                        style = outline_style(title)
                        numbered.append((p, center_y(item), title, style))

                chinese = [entry for entry in numbered if entry[3] == "chinese"]
                arabic = [entry for entry in numbered if entry[3] == "arabic"]
                if chinese:
                    first_chinese_index = min(
                        i for i, entry in enumerate(numbered) if entry[3] == "chinese"
                    )
                    prefix_arabic = numbered[:first_chinese_index]
                    if len(chinese) == 1 and prefix_arabic:
                        selected = prefix_arabic + chinese
                    else:
                        selected = chinese
                else:
                    selected = arabic
                anchors = [(page, target_y, target_title, True)]
                for p, y, text, _ in selected:
                    if y < target_y + 72 and p == page:
                        anchors[0] = (page, target_y, text, True)
                    elif p != anchors[-1][0] or y - anchors[-1][1] >= 150:
                        anchors.append((p, y, text, False))

            for i, (p, y, title, is_target) in enumerate(anchors):
                if i + 1 < len(anchors):
                    ep, ey = anchors[i + 1][0], anchors[i + 1][1]
                else:
                    ep, ey = end_page, end_y
                segments.append(
                    Segment(
                        chapter=chapter_idx,
                        target_title=target_title,
                        title=clean_title(title, target_title, is_target),
                        start_page=p,
                        start_y=y,
                        end_page=ep,
                        end_y=ey,
                        order=order,
                    )
                )
                order += 1
    return segments


def clean_title(text, target_title, is_target):
    if is_target:
        return target_title
    text = normalize_heading(text)
    if re.match(r"^(?:考点|考法|题型|实验)", text) and re.search(r"[：:]", text):
        text = re.sub(r"^[^：:]*[：:]", "", text)
    else:
        text = re.sub(r"^(?:[1-9]|十?[一二三四五六七八九]?)[.、．，,]\s*", "", text)
        if re.search(r"[：:]", text):
            head = re.split(r"[：:]", text, maxsplit=1)[0]
            if 2 <= len(head) <= 14:
                text = head
    text = re.sub(r"[，。；;]+$", "", text)
    return text.strip(" ：:、.") or target_title


def analyze(segments):
    by_chapter = {}
    for seg in segments:
        by_chapter.setdefault(seg.chapter, []).append(seg)
    for chapter in range(1, len(CHAPTERS) + 1):
        chapter_name = CHAPTERS[chapter - 1][2]
        print(f"\n{chapter_name} ({len(by_chapter.get(chapter, []))} cards)")
        for seg in by_chapter.get(chapter, []):
            end = "end" if seg.end_page is None else f"p{seg.end_page}@{seg.end_y:.0f}"
            print(f"  p{seg.start_page}@{seg.start_y:.0f}-{end}  {seg.title}")
    print(f"\nTotal: {len(segments)} cards")


class PageCache:
    def __init__(self, document, max_items=5):
        self.document = document
        self.max_items = max_items
        self.cache = {}
        self.order = []

    def get(self, printed_page):
        if printed_page in self.cache:
            return self.cache[printed_page]
        pdf_page_index = printed_page + 1
        page = self.document[pdf_page_index]
        info = self.document.extract_image(page.get_images(full=True)[0][0])
        from io import BytesIO

        image = Image.open(BytesIO(info["image"])).convert("RGB")
        if page.rotation:
            image = image.rotate(-page.rotation, expand=True)
        self.cache[printed_page] = image
        self.order.append(printed_page)
        if len(self.order) > self.max_items:
            old = self.order.pop(0)
            self.cache.pop(old, None)
        return image


def segment_ocr_items(rows, seg):
    end_page = seg.end_page
    for page in range(seg.start_page, seg.start_page + 8):
        if page not in rows:
            break
        if end_page is not None and page > end_page:
            break
        for item in rows[page]["items"]:
            compact = re.sub(r"\s+", "", item["text"]).lower()
            if compact in {
                "chapter",
                "content",
                "contents",
                "title",
                "date",
                "template",
                "color",
                "keywords关键词",
                "notes笔记",
                "review复习记录",
            } or compact.startswith(("keywords", "notes")):
                continue
            y = center_y(item)
            if page == seg.start_page and y < seg.start_y - 8:
                continue
            if end_page is not None:
                if page == end_page and seg.end_y is not None:
                    if y > seg.end_y + 8:
                        continue
                if page > end_page:
                    continue
            yield page, item


def content_x_range(rows, seg, page_width):
    boxes = []
    for page, item in segment_ocr_items(rows, seg):
        if item["conf"] < 0.55:
            continue
        xs = [point[0] for point in item["box"]]
        boxes.append((page, min(xs), max(xs), rows[page]["w"]))
    if not boxes:
        return int(page_width * 0.09), int(page_width * 0.91)
    ratios_min = [x0 / width for _, x0, _, width in boxes]
    ratios_max = [x1 / width for _, _, x1, width in boxes]
    x0_ratio = max(0.02, min(ratios_min) - 0.105)
    x1_ratio = min(0.98, max(ratios_max) + 0.105)
    if x1_ratio - x0_ratio < 0.64:
        center = (x0_ratio + x1_ratio) / 2
        x0_ratio = max(0.01, center - 0.32)
        x1_ratio = min(0.99, center + 0.32)
    return int(page_width * x0_ratio), int(page_width * x1_ratio)


def trim_last_footer(image):
    width, height = image.size
    pixels = np.asarray(image)
    ink = pixels.min(axis=2) < 225
    row_has_ink = ink.any(axis=1)
    runs = []
    start = None
    for y, has_ink in enumerate(row_has_ink):
        if has_ink and start is None:
            start = y
        elif not has_ink and start is not None:
            runs.append((start, y))
            start = None
    if start is not None:
        runs.append((start, height))
    if not runs:
        return image
    run_start, run_end = runs[-1]
    if run_start < height * 0.87 or run_end - run_start > height * 0.075:
        return image
    x_positions = np.where(ink[run_start:run_end].any(axis=0))[0]
    if x_positions.size == 0:
        return image
    x0, x1 = int(x_positions[0]), int(x_positions[-1]) + 1
    center = (x0 + x1) / 2
    if x1 - x0 > width * 0.38 or abs(center - width / 2) > width * 0.2:
        return image
    return image.crop((0, 0, width, max(1, run_start - 12)))


def trim_vertical(image):
    pixels = np.asarray(image)
    ink = pixels.min(axis=2) < 238
    rows_with_ink = np.where(ink.any(axis=1))[0]
    if rows_with_ink.size == 0:
        return None
    top = max(0, int(rows_with_ink[0]) - 18)
    bottom = min(image.height, int(rows_with_ink[-1]) + 19)
    return image.crop((0, top, image.width, bottom))


def render_segment(rows, cache, seg, chapter_start_page, is_first):
    last_printed = max(rows)
    end_page = seg.end_page if seg.end_page is not None else last_printed
    if seg.end_page is not None and seg.end_y is not None and seg.end_y <= 1:
        end_page -= 1
    page_first_y = {}
    for page, item in segment_ocr_items(rows, seg):
        if item["conf"] < 0.55:
            continue
        page_first_y[page] = min(page_first_y.get(page, 10_000), center_y(item))
    slices = []
    for page in range(seg.start_page, end_page + 1):
        if page not in rows:
            continue
        source = cache.get(page)
        width, height = source.size
        x0, x1 = content_x_range(rows, seg, rows[page]["w"])
        x0 = int(x0 / rows[page]["w"] * width)
        x1 = int(x1 / rows[page]["w"] * width)

        if page == seg.start_page:
            start_ocr = seg.start_y - (72 if is_first else 18)
            y0 = max(0, int(start_ocr / rows[page]["h"] * height))
        else:
            first_y = page_first_y.get(page)
            y0 = (
                int(max(0.045 * rows[page]["h"], first_y - 18) / rows[page]["h"] * height)
                if first_y is not None
                else int(0.045 * height)
            )

        full_bottom = int(0.9 * height)
        if page == seg.end_page and seg.end_y is not None and seg.end_y > 1:
            y1 = min(full_bottom, int((seg.end_y - 18) / rows[page]["h"] * height))
        else:
            y1 = full_bottom
        if y1 - y0 < 60:
            continue
        piece = source.crop((x0, y0, x1, y1))
        piece = trim_last_footer(piece)
        piece = trim_vertical(piece)
        if piece is not None and piece.height >= 35:
            slices.append((page, piece))
    if not slices:
        raise RuntimeError(f"Empty card: chapter {seg.chapter} {seg.title}")

    gap = 34
    common_width = max(piece.width for _, piece in slices)
    if common_width < 1550:
        scale = 1550 / common_width
    elif common_width > 1750:
        scale = 1650 / common_width
    else:
        scale = 1.0

    chunks = []
    current = []
    current_height = 0
    max_height = 3000 / scale
    for page, piece in slices:
        added = piece.height + (gap if current else 0)
        if current and current_height + added > max_height:
            chunks.append(current)
            current = []
            current_height = 0
            added = piece.height
        current.append((page, piece))
        current_height += added
    if current:
        chunks.append(current)

    rendered = []
    for chunk in chunks:
        total_height = sum(piece.height for _, piece in chunk) + gap * (len(chunk) - 1)
        canvas = Image.new("RGB", (common_width, total_height), "white")
        y = 0
        for _, piece in chunk:
            x = (common_width - piece.width) // 2
            canvas.paste(piece, (x, y))
            y += piece.height + gap
        target_width = 1650 if scale < 1 else max(1550, common_width)
        target_height = int(canvas.height * target_width / canvas.width)
        if target_width != canvas.width:
            canvas = canvas.resize(
                (target_width, target_height),
                getattr(Image, "Resampling", Image).LANCZOS,
            )
        rendered.append((canvas, [page for page, _ in chunk]))
    return rendered


def page_label(seg):
    if seg.end_page is None:
        return f"第 {seg.start_page} 页起"
    if seg.end_page <= seg.start_page or seg.end_y <= 1:
        last = seg.end_page - 1 if seg.end_y <= 1 else seg.end_page
    else:
        last = seg.end_page
    if last <= seg.start_page:
        return f"第 {seg.start_page} 页"
    return f"第 {seg.start_page}-{last} 页"


def image_page_label(pages):
    pages = sorted(set(pages))
    if len(pages) == 1:
        return f"第 {pages[0]} 页"
    return f"第 {pages[0]}-{pages[-1]} 页"


def gallery_html(manifest):
    groups = []
    for stage in ["初二上", "初二下", "初三"]:
        stage_chapters = [c for c in manifest["chapters"] if c["stage"] == stage]
        if not stage_chapters:
            continue
        stage_cards = sum(len(chapter["cards"]) for chapter in stage_chapters)
        stage_points = sum(chapter["points"] for chapter in stage_chapters)
        chapter_html = []
        for chapter in stage_chapters:
            cards = []
            for card in chapter["cards"]:
                image_path = (
                    f"{stage}/{chapter['folder']}/{card['file']}"
                ).replace("\\", "/")
                part = card.get("part", 1)
                parts = card.get("parts", 1)
                suffix = f" · {part}/{parts}" if parts > 1 else ""
                cards.append(
                    f'<a class="card" href="{html.escape(image_path)}" target="_blank">'
                    f'<img loading="lazy" src="{html.escape(image_path)}" '
                    f'alt="第{card["index"]}张知识卡片">'
                    f'<span>卡片 {card["index"]:02d}{suffix} · {html.escape(card["pages"])}</span>'
                    "</a>"
                )
            chapter_html.append(
                f'<section class="chapter"><div class="chapter-head">'
                f'<h3>{html.escape(chapter["name"])}</h3>'
                f'<span>{chapter["points"]} 个考点 · {len(cards)} 张图</span></div>'
                f'<div class="grid">{"".join(cards)}</div></section>'
            )
        groups.append(
            f'<section class="stage"><div class="stage-head">'
            f'<h2>{html.escape(stage)}</h2>'
            f'<span>{len(stage_chapters)} 章 · {stage_points} 个考点 · {stage_cards} 张图</span></div>'
            f'{"".join(chapter_html)}</section>'
        )
    return f"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>老谭初中物理 · 小考点卡片</title>
<style>
:root{{--ink:#18332f;--muted:#667a75;--paper:#f7f3e8;--line:#d9d2bf;--accent:#b4432f}}
*{{box-sizing:border-box}} body{{margin:0;background:var(--paper);color:var(--ink);
font-family:"Microsoft YaHei","PingFang SC",sans-serif}}
header{{padding:42px max(24px,calc((100vw - 1380px)/2));background:#173b35;color:#fff}}
header h1{{margin:0 0 8px;font-size:30px;letter-spacing:.04em}}
header p{{margin:0;color:#c7d8d3}} main{{max-width:1430px;margin:0 auto;padding:30px 24px 70px}}
.stage{{margin:36px 0 54px}} .stage-head,.chapter-head{{display:flex;align-items:baseline;
justify-content:space-between;gap:16px;border-bottom:2px solid var(--ink);padding-bottom:9px}}
.stage-head h2{{margin:0;font-size:25px}} .stage-head span,.chapter-head span{{color:var(--muted)}}
.chapter{{margin:28px 0 42px}} .chapter-head{{border-bottom-width:1px;border-color:var(--line)}}
.chapter-head h3{{margin:0;font-size:19px}} .grid{{display:grid;grid-template-columns:repeat(4,1fr);
gap:18px;margin-top:16px}} .card{{display:block;background:white;border:1px solid var(--line);
border-radius:9px;padding:9px;text-decoration:none;color:inherit;box-shadow:0 3px 12px #4b3d1c12;
transition:transform .16s ease,box-shadow .16s ease}} .card:hover{{transform:translateY(-2px);
box-shadow:0 7px 20px #4b3d1c22}} .card img{{display:block;width:100%;height:230px;object-fit:contain;
background:#fff;border-radius:4px}} .card span{{display:block;text-align:center;margin-top:7px;
font-size:13px;color:var(--muted)}}
footer{{padding:22px;text-align:center;color:var(--muted);border-top:1px solid var(--line)}}
@media(max-width:1000px){{.grid{{grid-template-columns:repeat(3,1fr)}}}}
@media(max-width:720px){{.grid{{grid-template-columns:repeat(2,1fr)}}header h1{{font-size:24px}}
.card img{{height:190px}}}} @media(max-width:430px){{main{{padding:18px 12px 50px}}.grid{{gap:10px}}}}
</style>
</head>
<body>
<header><h1>老谭初中物理 · 小考点卡片</h1>
<p>44 个章节，{manifest["total_cards"]} 个小考点，共 {manifest["total_images"]} 张图片 · 点击图片可查看高清原图</p></header>
<main>{"".join(groups)}</main>
<footer>按章节整理 · 原图清晰度已保留</footer>
</body></html>"""


def build_cards(selected_chapters=None):
    rows = load_rows()
    segments = build_segments(rows)
    if selected_chapters:
        segments = [seg for seg in segments if seg.chapter in selected_chapters]
    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)
    OUT_DIR.mkdir(parents=True)

    document = fitz.open(PDF_PATH)
    cache = PageCache(document)
    manifest = {
        "title": "老谭初中物理小考点卡片",
        "pdf": str(PDF_PATH),
        "total_cards": len(segments),
        "total_images": 0,
        "chapters": [],
    }
    previous_chapter = None
    by_chapter = {}
    for seg in segments:
        by_chapter.setdefault(seg.chapter, []).append(seg)

    for chapter_idx in sorted(by_chapter):
        stage, group_title, folder, start_page, _ = CHAPTERS[chapter_idx - 1]
        chapter_dir = OUT_DIR / stage / folder
        chapter_dir.mkdir(parents=True, exist_ok=True)
        cards = []
        for index, seg in enumerate(by_chapter[chapter_idx], start=1):
            rendered = render_segment(
                rows,
                cache,
                seg,
                chapter_start_page=start_page,
                is_first=(index == 1),
            )
            parts = len(rendered)
            for part_index, (image, pages) in enumerate(rendered, start=1):
                filename = (
                    f"卡片_{index:02d}.jpg"
                    if parts == 1
                    else f"卡片_{index:02d}-{part_index}.jpg"
                )
                image.save(
                    chapter_dir / filename,
                    "JPEG",
                    quality=91,
                    optimize=True,
                    progressive=True,
                    subsampling=0,
                )
                cards.append(
                    {
                        "index": index,
                        "part": part_index,
                        "parts": parts,
                        "file": filename,
                        "pages": image_page_label(pages),
                        "heading": seg.title,
                        "width": image.width,
                        "height": image.height,
                    }
                )
            print(
                f"C{chapter_idx:02d} {index:02d}/{len(by_chapter[chapter_idx]):02d} "
                f"{seg.start_page}-{seg.end_page} -> {parts} image(s)",
                flush=True,
            )
        manifest["total_images"] += len(cards)
        manifest["chapters"].append(
            {
                "number": chapter_idx,
                "stage": stage,
                "group": group_title,
                "folder": folder,
                "name": folder.split("_", 1)[1],
                "points": len(by_chapter[chapter_idx]),
                "cards": cards,
            }
        )
        previous_chapter = chapter_idx

    (OUT_DIR / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (OUT_DIR / "index.html").write_text(gallery_html(manifest), encoding="utf-8")
    (OUT_DIR / "使用说明.txt").write_text(
        "老谭初中物理小考点卡片\n\n"
        "1. 按“初二上 / 初二下 / 初三”分成三个大目录。\n"
        "2. 每个大目录内按原 PDF 的 44 个章节分别建立文件夹。\n"
        "3. 章节文件夹内的“卡片_01.jpg、卡片_02.jpg……”按原书顺序排列。\n"
        "4. 双击 index.html 可在浏览器中按章节浏览全部卡片；点击图片可打开高清原图。\n",
        encoding="utf-8-sig",
    )
    document.close()
    print(f"Done: {len(segments)} cards in {OUT_DIR}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--analyze", action="store_true")
    parser.add_argument("--build", action="store_true")
    parser.add_argument("--chapters", default="")
    args = parser.parse_args()
    rows = load_rows()
    segments = build_segments(rows)
    if args.analyze or not args.build:
        analyze(segments)
    if args.build:
        selected = {
            int(value) for value in args.chapters.split(",") if value.strip()
        }
        build_cards(selected or None)


if __name__ == "__main__":
    main()

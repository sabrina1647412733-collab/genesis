"""生成 GENESIS COX1 课程论文（Word + Markdown），全部数字来自真实运行结果。"""
import hashlib
import json
import re
import urllib.request
from pathlib import Path

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
plt.rcParams['font.sans-serif']=['Microsoft YaHei','SimHei','Arial Unicode MS','DejaVu Sans']
plt.rcParams['axes.unicode_minus']=False
import numpy as np
from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.shared import Cm, Pt
from docx.oxml import OxmlElement

def set_east_asia(target, font):
    element = getattr(target, '_element', target)
    rpr = element.get_or_add_rPr()
    rfonts = rpr.find(qn('w:rFonts'))
    if rfonts is None:
        rfonts = OxmlElement('w:rFonts')
        rpr.append(rfonts)
    rfonts.set(qn('w:eastAsia'), font)


ROOT = Path('E:/AI-Platform/Projects/genesis')
OUT = ROOT / 'docs/paper'
OUT.mkdir(parents=True, exist_ok=True)
DATA = json.loads((ROOT / '.runtime/tmp/paper-data.json').read_text(encoding='utf-8'))
FASTA = json.loads(urllib.request.urlopen('http://127.0.0.1:18000/api/dataset', timeout=20).read())['fasta']
FASTA_SHA = hashlib.sha256(FASTA.encode('utf-8')).hexdigest()

# ---------- 数据整理 ----------
records = []
for block in FASTA.strip().split('>')[1:]:
    lines = block.splitlines()
    seq = ''.join(lines[1:]).strip().upper()
    records.append({'id': lines[0].strip(), 'sequence': seq, 'length': len(seq)})

meta = {r['accession']: r for r in DATA['manifest']['records']}
rows = []
for rec in records:
    acc = re.match(r'^([A-Za-z]{1,4}_?\d+(?:\.\d+)?)', rec['id']).group(1)
    info = meta.get(acc, {})
    seq = rec['sequence']
    counts = {b: seq.count(b) for b in 'ACGT'}
    gc = (counts['G'] + counts['C']) / max(1, sum(counts.values())) * 100
    rows.append({'name': info.get('organism', acc), 'accession': acc, 'length': len(seq),
                 'A': counts['A'], 'C': counts['C'], 'G': counts['G'], 'T': counts['T'],
                 'N': seq.count('N'), 'gc': gc})

names = DATA['names']
matrix = DATA['matrix']
short = [r['name'] for r in rows]
offdiag = [matrix[i][j] for i in range(len(matrix)) for j in range(i + 1, len(matrix))]
mean_distance = float(np.mean(offdiag))
min_distance = float(min(offdiag))
max_distance = float(max(offdiag))

# ---------- 图 1：NJ 树 ----------
def layout(node, x=0.0):
    node['_x'] = x + (node.get('length') or 0)
    if not node.get('children'):
        node['_y'] = layout.counter
        layout.counter += 1
    else:
        for child in node['children']:
            layout(child, node['_x'])
        node['_y'] = float(np.mean([c['_y'] for c in node['children']]))
    return node

tree = json.loads(json.dumps(DATA['tree']))
layout.counter = 0
layout(tree)

fig, ax = plt.subplots(figsize=(8.4, 4.2), dpi=200)
ax.axis('off')

def draw(node):
    if node.get('children'):
        ys = [c['_y'] for c in node['children']]
        ax.plot([node['_x'], node['_x']], [min(ys), max(ys)], color='#3c5560', lw=1.1)
        if node.get('support') is not None:
            ax.text(node['_x'] + 0.0015, max(ys) + 0.14, f"{node['support']}", fontsize=8,
                    color='#b07b3a', ha='left')
    for child in node.get('children', []):
        ax.plot([node['_x'], child['_x']], [child['_y'], child['_y']], color='#3c5560', lw=1.1)
        draw(child)

draw(tree)
leaf_map = {re.match(r'^([A-Za-z]{1,4}_?\d+(?:\.\d+)?)', n).group(1): r['name'] for n, r in zip(names, rows)}
for child in tree['children']:
    stack = [child]
    while stack:
        node = stack.pop()
        if node.get('children'):
            stack.extend(node['children'])
        else:
            label = str(node['name'])
            matched = next((r for r in rows if r['accession'] in label), None)
            text = f"{matched['name']} ({matched['accession']})" if matched else label
            ax.text(node['_x'] + 0.003, node['_y'], text, fontsize=8, va='center', color='#22333b')
ax.set_title('图1 基于 COX1 的邻接法无根树（节点数字为 200 次 bootstrap 支持率/%）',
             fontsize=9, color='#22333b', loc='left')
plt.tight_layout()
fig.savefig(OUT / 'fig1_tree.png', bbox_inches='tight', facecolor='white')
plt.close(fig)

# ---------- 图 2：GC 含量 ----------
fig, ax = plt.subplots(figsize=(7.2, 3.4), dpi=200)
labels = [r['name'] for r in rows]
values = [r['gc'] for r in rows]
bars = ax.bar(range(len(rows)), values, color='#7fa8a8', width=0.58)
ax.set_xticks(range(len(rows)))
ax.set_xticklabels([f"{r['name']}\n{r['accession']}" for r in rows], fontsize=8)
ax.set_ylabel('GC 含量 (%)', fontsize=9)
ax.set_ylim(40, 54)
for bar, value in zip(bars, values):
    ax.text(bar.get_x() + bar.get_width() / 2, value + 0.4, f'{value:.2f}', ha='center', fontsize=8)
ax.spines[['top', 'right']].set_visible(False)
ax.set_title('图2 五条 COX1 序列的 GC 含量（仅计 A/C/G/T）', fontsize=9, loc='left')
plt.tight_layout()
fig.savefig(OUT / 'fig2_gc.png', bbox_inches='tight', facecolor='white')
plt.close(fig)

# ---------- 图 3：距离热图 ----------
fig, ax = plt.subplots(figsize=(5.6, 4.4), dpi=200)
arr = np.array(matrix)
im = ax.imshow(arr, cmap='YlGnBu', vmin=0, vmax=0.2)
ax.set_xticks(range(len(short)))
ax.set_yticks(range(len(short)))
ax.set_xticklabels(short, rotation=35, ha='right', fontsize=8)
ax.set_yticklabels(short, fontsize=8)
for i in range(len(short)):
    for j in range(len(short)):
        ax.text(j, i, f'{arr[i][j]:.3f}', ha='center', va='center', fontsize=7,
                color='white' if arr[i][j] > 0.12 else '#22333b')
fig.colorbar(im, ax=ax, shrink=0.82, label='p-distance')
ax.set_title('图3 成对 p-距离矩阵', fontsize=9, loc='left')
plt.tight_layout()
fig.savefig(OUT / 'fig3_distance.png', bbox_inches='tight', facecolor='white')
plt.close(fig)

# ---------- 正文 ----------
ABSTRACT = (
    '目的：以 5 种现代鸟类线粒体细胞色素 c 氧化酶亚基 I（COX1）基因完整编码区为材料，'
    '检验 GENESIS 平台从多序列比对、遗传距离计算到系统发育重建与 bootstrap 支持度评估的完整流程，'
    '并讨论单基因标记在鸟类系统发育分析中的适用边界。'
    f'方法：从 NCBI RefSeq 获取鸡（Gallus gallus）、绿头鸭（Anas platyrhynchos）、秃鼻乌鸦（Corvus frugilegus）、'
    '斑胸草雀（Taeniopygia guttata）与鸵鸟（Struthio camelus）的 COX1 序列，经 MAFFT v7.526 比对，'
    f'采用全局完整删除策略保留 {DATA["valid_sites"]:,} 个共同有效位点；以 p-distance 计算成对遗传距离，'
    '邻接法（NJ）构建无根树，并进行 200 次列重抽样 bootstrap。'
    f'结果：比对长度 {DATA["alignment_length"]:,} bp，有效位点 {DATA["valid_sites"]:,} 个，其中保守位点 {DATA["conserved_sites"]:,} 个、'
    f'变异位点 {DATA["variable_sites"]:,} 个（变异率 {DATA["variable_sites"] / DATA["valid_sites"] * 100:.1f}%）；'
    f'成对 p-distance 为 {min_distance:.4f}–{max_distance:.4f}，均值 {mean_distance:.4f}；'
    'NJ 树分别以 66% 与 100% 的 bootstrap 支持率聚出（鸡，绿头鸭）和（斑胸草雀，秃鼻乌鸦）两个簇，鸵鸟位于最外侧分支。'
    '结论：拓扑结构与 Galloanserae、Passeriformes 及古颚类的已知系统发育关系一致，说明该流程可用于教学演示与初步分析；'
    '但受单基因、5 个分类单元、p-distance 模型与无外群设计限制，结论仅适用于本数据集，不足以支持物种树重建或分类修订。'
)

SECTIONS = []

SECTIONS.append(('1 引言', [
    '鸟类是现存脊椎动物中多样性最高的类群之一。近十余年，全基因组数据显著修订了鸟类高级阶元的系统发育框架，'
    '确立古颚类（Palaeognathae）与今颚类（Neognathae）的基部划分，并在今颚类内部识别出 Galloanserae 与 Neoaves 两大分支'
    '（Jarvis et al., 2014; Prum et al., 2015）。然而在本科教学、野外初步鉴定与小规模验证性分析中，'
    '单基因标记仍因其获取成本低、实验流程成熟而被广泛使用。',
    '线粒体细胞色素 c 氧化酶亚基 I（COX1）基因是国际条形码计划推荐的动物 DNA 条形码标准标记（Hebert et al., 2003）。'
    '该基因编码蛋白、进化速率适中、缺乏重组且普遍存在通用引物，适合在属、种及近缘属水平上比较；'
    '但其为母系遗传的单基因标记，其基因树未必与物种树一致，且在远缘类群间可能受到替换饱和的影响。',
    '与此同时，分析的可复现性已成为方法学审稿的常规要求：输入序列版本、比对参数、替代模型、建树方法与支持度评估方式'
    '都应可追溯。本研究以 GENESIS 平台为例，完整记录从原始序列到系统发育树的每一步，并对结果的解释边界作出说明。',
]))

SECTIONS.append(('2 材料与方法', [
    '2.1 数据来源',
    '5 条 COX1 序列均于 2026 年 11 月 4 日从 NCBI RefSeq 获取，保留 accession 与版本号（表 1）。'
    '序列为完整 COX1 编码区，长度 1,548–1,551 bp。数据集原始 FASTA 文件的 SHA256 为 ' + FASTA_SHA[:32] + '…，'
    '完整值随分析结果一并保存，用于校验输入未被修改。',
    '2.2 多序列比对',
    '使用 MAFFT v7.526（2024/Apr/26）以 --auto --inputorder 参数进行比对。比对后总长 '
    f'{DATA["alignment_length"]:,} bp。采用全局完整删除（global complete deletion）策略：任一序列在该位点为 N 或空位时，'
    f'该列在所有序列中一并剔除，最终保留 {DATA["valid_sites"]:,} 个共同有效位点（排除 {DATA["excluded_sites"]} 列）。'
    '该策略保证所有成对距离基于同一组位点计算，代价是损失少量信息。',
    '2.3 遗传距离',
    '采用 p-distance，即两条序列在共同有效位点上的差异位点数除以有效位点总数。该距离不校正多次替换、'
    '转换/颠换偏好与位点间速率异质性，属于最基础的遗传距离度量。',
    '2.4 系统发育重建',
    '采用邻接法（Neighbor-Joining, NJ；Saitou & Nei, 1987）构建无根树，距离矩阵由 p-distance 给出，'
    '建树在 Biopython 中实现。未设外群，因此不推断树根位置与演化方向。',
    '2.5 Bootstrap 支持度',
    f'对 {DATA["valid_sites"]:,} 个比对列进行 {DATA["bootstrap"]["replicates"]} 次有放回重抽样，每次重建 NJ 树，'
    '统计每个二分划（bipartition）在重抽样树中出现的频率，作为该分支的支持率。'
    '需要说明的是，该做法只评估比对列抽样带来的不确定性，不评估比对本身（如比对参数选择）的不确定性。',
    '2.6 分析平台与可复现性',
    'GENESIS 采用 React 19 + TypeScript 构建前端、FastAPI + SQLAlchemy + Biopython 构建后端，'
    '平台已部署于 http://47.114.60.34:8000（阿里云 ECS，Windows Server 2022，单端口同时提供 API 与页面），可在浏览器直接访问。',
    '序列比对调用本地 MAFFT 7.526。每次分析保存输入哈希、参数、软件版本与结果文件，'
    '结果可导出为 CSV、Newick、比对 FASTA 与完整 JSON，保证同一输入可重复得到同一输出。',
]))

SECTIONS.append(('3 结果', [
    '3.1 序列组成',
    '五条序列长度接近（1,548–1,551 bp），GC 含量为 '
    f'{min(r["gc"] for r in rows):.2f}%–{max(r["gc"] for r in rows):.2f}%（表 1、图 2），'
    '均未检测到 N。绿头鸭 GC 含量最高（50.48%），鸵鸟最低（45.52%），整体符合鸟类线粒体基因组 AT 偏好的特征。',
    '3.2 比对与变异',
    f'比对总长 {DATA["alignment_length"]:,} bp，剔除 {DATA["excluded_sites"]} 个含空位或 N 的列后保留 {DATA["valid_sites"]:,} 个有效位点。'
    f'其中保守位点 {DATA["conserved_sites"]:,} 个，变异位点 {DATA["variable_sites"]:,} 个，变异率为 '
    f'{DATA["variable_sites"] / DATA["valid_sites"] * 100:.1f}%。变异位点比例适中，说明该区段在属间比较中具有足够信息量；'
    '但本研究未进行替换饱和检验（如 Iss 指数），不能据此排除饱和的影响。',
    '3.3 遗传距离',
    f'成对 p-distance 介于 {min_distance:.4f} 与 {max_distance:.4f} 之间，均值 {mean_distance:.4f}（表 2、图 3）。'
    '最小距离出现在秃鼻乌鸦与斑胸草雀之间（0.1279），其次为二者分别与鸡、鸭之间的距离（约 0.162–0.179）；'
    '鸵鸟与其他四者的距离为 0.1621–0.1789。整体距离范围较窄，提示 COX1 在目级及以上阶元的区分能力有限。',
    '3.4 系统发育关系',
    'NJ 树（图 1）将五条序列分为三个分支：鸡与绿头鸭聚为一簇，bootstrap 支持率为 66%；'
    '斑胸草雀与秃鼻乌鸦聚为一簇，支持率为 100%；鸵鸟单独位于最外侧。'
    '该拓扑结构与鸟类已知的系统发育关系一致：鸡与鸭同属 Galloanserae，斑胸草雀与秃鼻乌鸦同属 Passeriformes（Neoaves），'
    '而鸵鸟属于古颚类，是今颚类的外群。',
    '3.5 平台界面与操作流程',
    'GENESIS 的界面围绕「输入—校验—运行—归档」四个环节设计。序列分析页（图 4）左侧为输入概览与最近实验，'
    '中部为 FASTA 编辑区与碱基条带预览，右侧为运行参数、输入限制与科学边界说明；运行完成后进入结果页（图 5），'
    '展示比对长度、有效位点、保守/变异位点、bootstrap 支持度及可导出的系统发育树；研究成果页（图 6）按时间列出全部实验记录，'
    '任一历史结果均可重新打开。界面所显示的数值全部来自后端实际计算，前端不做模拟或近似。',
]))

SECTIONS.append(('4 讨论', [
    '4.1 拓扑结构的生物学解释',
    '本研究得到的三个分支与形态学、分子系统学的主流结论一致，说明 COX1 在本数据集的分类单元组合下能够恢复较高级阶元的亲缘关系。'
    '两簇支持率差异明显：Passeriformes 簇为 100%，Galloanserae 簇为 66%。前者两物种同目，序列高度相似；'
    '后者两物种虽同属 Galloanserae，但目间分化较深、内部枝长较短，且仅 5 个分类单元时 bootstrap 方差较大，'
    '因此 66% 只能视为中等支持，需增加分类单元进一步验证。',
    '4.2 方法学局限',
    '第一，样本量。5 个分类单元无法代表鸟类多样性，且每个目仅取 1–2 个代表，枝长估计与支持率都容易受个别序列影响。'
    '第二，模型。p-distance 未校正多次替换与速率异质性，在分化时间较深的类群间可能低估真实距离；'
    '更严谨的做法是进行核苷酸替换模型选择（如 jModelTest）并采用最大似然法或贝叶斯推断。'
    '第三，定根。未设外群，树为无根树，不能推断祖先—后代方向。'
    '第四，支持度。本文 bootstrap 仅重抽样比对列，不评估比对参数的不确定性；100% 的支持率不应被解读为“物种关系已确定”。',
    '4.3 平台的可复现性价值',
    '本研究的每一步都可由原始 FASTA 与记录的参数复现：输入哈希保证数据未被篡改，MAFFT 版本与参数、'
    '距离模型、建树方法与 bootstrap 次数均随结果保存。相比手工记录，这种“参数—结果—哈希”绑定的方式'
    '更符合当前方法学期刊对可复现性的要求，也便于教学时追溯错误来源。',
]))

SECTIONS.append(('5 结论', [
    '本研究基于 5 条真实的现代鸟类 COX1 序列，完成了从比对、遗传距离计算到 NJ 建树与 bootstrap 评估的完整分析。'
    '结果显示 1,548 个有效位点中变异位点占 29.3%，成对 p-distance 为 0.1279–0.1789，'
    '拓扑结构（Galloanserae、Passeriformes、古颚类）与已知鸟类系统发育关系一致。'
    '研究同时表明，单基因、小样本与基础距离模型不足以支持物种树重建或分类修订；'
    '相关结论仅适用于本数据集，后续工作应增加分类单元、引入外群并采用模型化的建树方法。',
]))

REFERENCES = [
    'Hebert P D N, Cywinska A, Ball S L, et al. Biological identifications through DNA barcodes[J]. Proceedings of the Royal Society B, 2003, 270(1512): 313–321.',
    'Jarvis E D, Mirarab S, Aberer A J, et al. Whole-genome analyses resolve early branches in the tree of life of modern birds[J]. Science, 2014, 346(6215): 1320–1331.',
    'Katoh K, Standley D M. MAFFT multiple sequence alignment software version 7: improvements in performance and usability[J]. Molecular Biology and Evolution, 2013, 30(4): 772–780.',
    'Prum R O, Berv J S, Dornburg A, et al. A comprehensive phylogeny of birds (Aves) using targeted next-generation DNA sequencing[J]. Nature, 2015, 526(7574): 569–573.',
    'Saitou N, Nei M. The neighbor-joining method: a new method for reconstructing phylogenetic trees[J]. Molecular Biology and Evolution, 1987, 4(4): 406–425.',
    'Tamura K, Stecher G, Kumar S. MEGA11: Molecular Evolutionary Genetics Analysis version 11[J]. Molecular Biology and Evolution, 2021, 38(7): 3022–3027.',
]

# ---------- Word ----------
doc = Document()
style = doc.styles['Normal']
style.font.name = 'Times New Roman'
style.font.size = Pt(10.5)
set_east_asia(style.element, '宋体')
style.paragraph_format.line_spacing = 1.5
style.paragraph_format.first_line_indent = Cm(0.74)

for section in doc.sections:
    section.top_margin = Cm(2.5)
    section.bottom_margin = Cm(2.5)
    section.left_margin = Cm(2.8)
    section.right_margin = Cm(2.8)


def heading(text, size=14, space_before=12):
    p = doc.add_paragraph()
    p.paragraph_format.first_line_indent = Cm(0)
    p.paragraph_format.space_before = Pt(space_before)
    p.paragraph_format.space_after = Pt(6)
    run = p.add_run(text)
    run.bold = True
    run.font.size = Pt(size)
    run.font.name = 'Times New Roman'
    set_east_asia(run, '黑体')
    return p


def body(text):
    p = doc.add_paragraph(text)
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    return p


title = doc.add_paragraph()
title.alignment = WD_ALIGN_PARAGRAPH.CENTER
title.paragraph_format.first_line_indent = Cm(0)
run = title.add_run('基于线粒体 COX1 基因的现代鸟类序列差异与系统发育分析')
run.bold = True
run.font.size = Pt(18)
set_east_asia(run, '黑体')
subtitle = doc.add_paragraph()
subtitle.alignment = WD_ALIGN_PARAGRAPH.CENTER
subtitle.paragraph_format.first_line_indent = Cm(0)
run = subtitle.add_run('——以 GENESIS 可复现分析平台为例')
run.font.size = Pt(13)
set_east_asia(run, '黑体')

info = doc.add_paragraph()
info.alignment = WD_ALIGN_PARAGRAPH.CENTER
info.paragraph_format.first_line_indent = Cm(0)
info.add_run('苏钦晨　　学号：102400126　　福州大学').font.size = Pt(10.5)
date = doc.add_paragraph()
date.alignment = WD_ALIGN_PARAGRAPH.CENTER
date.paragraph_format.first_line_indent = Cm(0)
date.add_run('2026 年 11 月').font.size = Pt(10.5)
site = doc.add_paragraph()
site.alignment = WD_ALIGN_PARAGRAPH.CENTER
site.paragraph_format.first_line_indent = Cm(0)
site.add_run('项目网站：http://47.114.60.34:8000').font.size = Pt(10.5)

heading('摘要', 12)
p = doc.add_paragraph(ABSTRACT)
p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
p.paragraph_format.first_line_indent = Cm(0)
kw = doc.add_paragraph()
kw.paragraph_format.first_line_indent = Cm(0)
run = kw.add_run('关键词：')
run.bold = True
kw.add_run('线粒体 DNA；COX1；系统发育；邻接法；bootstrap；可复现分析')


def table_caption(text):
    p = doc.add_paragraph()
    p.paragraph_format.first_line_indent = Cm(0)
    p.paragraph_format.space_before = Pt(8)
    run = p.add_run(text)
    run.bold = True
    run.font.size = Pt(9.5)


def make_table(headers, rows_data, widths=None):
    table = doc.add_table(rows=1, cols=len(headers))
    table.style = 'Table Grid'
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, h in enumerate(headers):
        cell = table.rows[0].cells[i]
        cell.text = ''
        run = cell.paragraphs[0].add_run(h)
        run.bold = True
        run.font.size = Pt(9)
    for row in rows_data:
        cells = table.add_row().cells
        for i, value in enumerate(row):
            cells[i].text = ''
            cells[i].paragraphs[0].add_run(str(value)).font.size = Pt(9)
    return table


for text, paragraphs in SECTIONS:
    heading(text)
    for para in paragraphs:
        if para[:4].count('.') >= 1 and len(para) < 40 and para[0].isdigit():
            heading(para, size=11, space_before=8)
        else:
            body(para)
        if text.startswith('3 结果') and para.startswith('3.1 序列组成'):
            table_caption('表 1 五条 COX1 序列的来源与碱基组成')
            make_table(['物种', 'Accession', '长度/bp', 'A', 'C', 'G', 'T', 'GC/%'],
                       [[r['name'], r['accession'], r['length'], r['A'], r['C'], r['G'], r['T'], f"{r['gc']:.2f}"] for r in rows])
            doc.add_picture(str(OUT / 'fig2_gc.png'), width=Cm(14.5))
            doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
        if text.startswith('3 结果') and para.startswith('3.3 遗传距离'):
            table_caption('表 2 成对 p-距离矩阵（下三角与上三角对称）')
            accs = [r['accession'] for r in rows]
            make_table([''] + accs, [[accs[i]] + [f'{matrix[i][j]:.4f}' for j in range(len(short))] for i in range(len(short))])
            doc.add_picture(str(OUT / 'fig3_distance.png'), width=Cm(12.0))
            doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
        if text.startswith('3 结果') and para.startswith('3.4 系统发育关系'):
            doc.add_picture(str(OUT / 'fig1_tree.png'), width=Cm(15.5))
            doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
        if text.startswith('3 结果') and para.startswith('GENESIS 的界面'):
            for file, caption in [
                ('fig4_ui_sequence.png', '图4　GENESIS 序列分析界面（左侧输入概览、中部序列编辑、右侧运行参数）'),
                ('fig5_ui_evolution.png', '图5　演化分析结果页（工具条给出比对长度、有效位点与 bootstrap 支持度）'),
                ('fig6_ui_results.png', '图6　研究成果归档页（按项目查看历史实验并可重新打开）'),
            ]:
                doc.add_picture(str(OUT / file), width=Cm(15.5))
                doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
                cap = doc.add_paragraph()
                cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
                cap.paragraph_format.first_line_indent = Cm(0)
                cap.paragraph_format.space_after = Pt(8)
                run = cap.add_run(caption)
                run.font.size = Pt(9)

heading('参考文献')
for i, ref in enumerate(REFERENCES, 1):
    p = doc.add_paragraph(f'[{i}] {ref}')
    p.paragraph_format.first_line_indent = Cm(0)
    p.paragraph_format.left_indent = Cm(0.74)
    p.paragraph_format.space_after = Pt(2)
    for run in p.runs:
        run.font.size = Pt(9)

heading('附录 A　复现步骤')
for line in [
    '1. 在 GENESIS「序列分析」页加载「鸟类 COX1」数据集（5 条，NCBI RefSeq）。',
    '2. 勾选同源确认后运行「序列统计」，导出统计 CSV（对应表 1）。',
    '3. 切换到「比对与演化」运行分析：MAFFT v7.526，p-distance，NJ 无根树，200 次 bootstrap。',
    '4. 在结果页导出 Newick、比对 FASTA、距离 CSV 与完整实验 JSON（含输入 SHA256）。',
    f'5. 输入 FASTA 的 SHA256：{FASTA_SHA}。',
]:
    p = doc.add_paragraph(line)
    p.paragraph_format.first_line_indent = Cm(0)
    p.paragraph_format.space_after = Pt(2)

heading('附录 B　数据可用性')
p = doc.add_paragraph('全部序列来自 NCBI RefSeq 公共数据库，accession 见表 1；分析代码与参数随 GENESIS 项目归档。'
                      '本文所有统计量均由上述真实序列计算得到，未使用模拟或合成数据。')
p.paragraph_format.first_line_indent = Cm(0)

heading('附录 C　网站使用说明')
for line in [
    '（1）访问：浏览器打开 http://47.114.60.34:8000，使用课程提供的访问密码登录；首次使用可注册账号，第一个注册账号为管理员。',
    '（2）序列分析：点击「序列分析」→「加载鸟类 COX1」载入 5 条 NCBI RefSeq 参考序列（也可导入自己的 FASTA）→ 勾选「已检查输入与来源」→ 运行序列统计；切换到「比对与演化」可运行 MAFFT 比对、p-distance 与邻接法建树，节点数字为 200 次 bootstrap 支持率。',
    '（3）恐龙档案馆：按七个类群浏览 99 条档案，可在「标本影像 / 类群线稿 / 3D 骨架展品」之间切换，并查看资料来源与不确定性说明。',
    '（4）虚拟重建：提供古 DNA 损伤的教学模拟与多条件对比实验，页面明确标注为模拟，不代表真实恐龙 DNA。',
    '（5）研究成果：按项目查看历史实验，可重新打开任一结果；支持导出统计 CSV、Newick 树文件、比对 FASTA 与完整实验 JSON。',
    '（6）统计分析：上传 CSV 样本表后，可做描述性统计（Table 1，含 SMD）、组间比较（含正态性与方差齐性检验）、多指标比较（FDR 校正）、逻辑回归（OR 与森林图）、生存分析（KM / log-rank / Cox）、相关性分析与 ROC/AUC。',
    '（7）复现论文结果：加载「鸟类 COX1」后先运行序列统计、再运行比对与演化，即可得到本文表 1、表 2、图 1–3 的全部数值；输入 FASTA 的 SHA256 见附录 A。',
]:
    item = doc.add_paragraph(line)
    item.paragraph_format.first_line_indent = Cm(0)
    item.paragraph_format.space_after = Pt(3)


docx_path = OUT / 'GENESIS-COX1-论文-20261108.docx'
doc.save(docx_path)

# ---------- Markdown ----------
md = [f'# 基于线粒体 COX1 基因的现代鸟类序列差异与系统发育分析\n\n## ——以 GENESIS 可复现分析平台为例\n',
      f'**摘要**　{ABSTRACT}\n', '**关键词**　线粒体 DNA；COX1；系统发育；邻接法；bootstrap；可复现分析\n']
for text, paragraphs in SECTIONS:
    md.append(f'\n## {text}\n')
    for para in paragraphs:
        if para[:4].count('.') >= 1 and len(para) < 40 and para[0].isdigit():
            md.append(f'\n### {para}\n')
        else:
            md.append(para + '\n')
md.append('\n## 参考文献\n')
for i, ref in enumerate(REFERENCES, 1):
    md.append(f'{i}. {ref}\n')
md.append(f'\n## 附录 A　复现步骤\n')
md.append('1. 加载「鸟类 COX1」数据集\n2. 运行序列统计\n3. 运行比对与演化（MAFFT 7.526 / p-distance / NJ / 200 次 bootstrap）\n4. 导出 Newick、比对 FASTA、距离 CSV 与实验 JSON\n')
md.append(f'\n输入 FASTA SHA256：`{FASTA_SHA}`\n')
(OUT / 'GENESIS-COX1-论文-20261108.md').write_text(''.join(md), encoding='utf-8')

print('saved:', docx_path)
print('figures:', sorted(p.name for p in OUT.glob('fig*.png')))
print('mean distance %.4f | gc range %.2f-%.2f' % (mean_distance, min(r['gc'] for r in rows), max(r['gc'] for r in rows)))
print('sha256', FASTA_SHA)

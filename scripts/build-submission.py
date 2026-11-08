"""在桌面组装给老师的提交文件夹：论文、使用说明、图表、截图、部署文档、源码。"""
import shutil
import zipfile
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt

ROOT = Path('E:/AI-Platform/Projects/genesis')
DESKTOP = Path('C:/Users/Sabrina/Desktop')
TARGET = DESKTOP / 'GENESIS-课程提交-苏钦晨'
PAPER_DIR = ROOT / 'docs/paper'
TMP = ROOT / '.runtime/tmp'
URL = 'http://47.114.60.34:8000'
PASSWORD = '59ac0b786241fd3e'

if TARGET.exists():
    shutil.rmtree(TARGET)
for sub in ['01 论文', '02 论文图表', '03 网站截图', '04 部署与维护', '05 源代码']:
    (TARGET / sub).mkdir(parents=True)

# ---------- 复制文件 ----------
shutil.copy2(PAPER_DIR / 'GENESIS-COX1-论文-20261108.docx', TARGET / '01 论文' / '基于线粒体COX1基因的现代鸟类序列差异与系统发育分析.docx')
for fig in ['fig1_tree.png', 'fig2_gc.png', 'fig3_distance.png']:
    shutil.copy2(PAPER_DIR / fig, TARGET / '02 论文图表' / fig)
for src, name in [('sub-home.png', '网站首页.png'), ('sub-archive.png', '恐龙档案馆.png'),
                  ('sub-stats.png', '统计分析.png'), ('fig4_ui_sequence.png', '序列分析界面.png'),
                  ('fig5_ui_evolution.png', '演化分析结果.png'), ('fig6_ui_results.png', '研究成果归档.png')]:
    path = TMP / src if (TMP / src).exists() else PAPER_DIR / src
    if path.exists():
        shutil.copy2(path, TARGET / '03 网站截图' / name)
shutil.copy2(ROOT / 'docs/DEPLOY-20261108.md', TARGET / '04 部署与维护' / '服务器部署说明.md')

# ---------- 源码压缩包 ----------
SOURCE_ZIP = TARGET / '05 源代码' / 'GENESIS-源代码.zip'
EXCLUDE_DIRS = {'node_modules', '.venv', 'dist', '__pycache__', '.git', '.runtime', 'backups', 'storage'}
with zipfile.ZipFile(SOURCE_ZIP, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
    for path in ROOT.rglob('*'):
        if not path.is_file():
            continue
        parts = set(path.relative_to(ROOT).parts)
        if parts & EXCLUDE_DIRS or path.suffix in {'.pyc', '.log'}:
            continue
        if path.name == '.env':
            continue
        z.write(path, path.relative_to(ROOT).as_posix())

# ---------- 使用说明文档 ----------
def set_east_asia(target, font):
    element = getattr(target, '_element', target)
    rpr = element.get_or_add_rPr()
    rfonts = rpr.find(qn('w:rFonts'))
    if rfonts is None:
        rfonts = OxmlElement('w:rFonts')
        rpr.append(rfonts)
    rfonts.set(qn('w:eastAsia'), font)

doc = Document()
style = doc.styles['Normal']
style.font.name = 'Times New Roman'
style.font.size = Pt(10.5)
set_east_asia(style, '宋体')
style.paragraph_format.line_spacing = 1.4

for section in doc.sections:
    section.top_margin = Cm(2.2)
    section.bottom_margin = Cm(2.2)
    section.left_margin = Cm(2.4)
    section.right_margin = Cm(2.4)


def heading(text, size=13, before=10):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(before)
    p.paragraph_format.space_after = Pt(4)
    run = p.add_run(text)
    run.bold = True
    run.font.size = Pt(size)
    set_east_asia(run, '黑体')
    return p


def para(text, indent=True):
    p = doc.add_paragraph(text)
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    if indent:
        p.paragraph_format.first_line_indent = Cm(0.74)
    return p


def bullet(text):
    p = doc.add_paragraph('• ' + text)
    p.paragraph_format.left_indent = Cm(0.6)
    p.paragraph_format.first_line_indent = Cm(0)
    p.paragraph_format.space_after = Pt(2)
    return p


title = doc.add_paragraph()
title.alignment = WD_ALIGN_PARAGRAPH.CENTER
run = title.add_run('GENESIS 生物信息学分析平台\n网站说明与演示指南')
run.bold = True
run.font.size = Pt(18)
set_east_asia(run, '黑体')

sub = doc.add_paragraph()
sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
sub.add_run('苏钦晨　学号：102400126　福州大学　2026 年 11 月').font.size = Pt(10.5)

heading('一、网站访问')
para('网址：' + URL)
para('登录密码：' + PASSWORD)
para('说明：网站部署在阿里云服务器上，任何人可打开浏览公开内容；新建项目、运行分析、上传数据需要登录。建议使用 Chrome / Edge 浏览器，首次打开如显示旧界面请按 Ctrl + F5 强制刷新。')

heading('二、网站功能')
for line in [
    '中央研究大厅：DNA 双螺旋交互展示、参考数据集概览、化石档案预览、最近实验记录。',
    '序列分析：加载 5 条 NCBI RefSeq 真实鸟类 COX1 序列或导入自己的 FASTA，做碱基统计、MAFFT 比对、p-distance、邻接法建树，并给出 200 次 bootstrap 支持率。',
    '恐龙档案馆：99 条恐龙档案，按七个类群浏览，含标本影像、类群线稿、3D 骨架展品与资料来源说明。',
    '虚拟重建：古 DNA 损伤的教学模拟与多条件对比实验（明确标注为模拟，不是真实恐龙 DNA）。',
    '研究成果：按项目查看历史实验，可重新打开任一结果并导出 CSV / Newick / 比对 FASTA / JSON。',
    '统计分析：上传样本表（CSV）后可做描述性统计（Table 1，含 SMD）、组间比较（含正态性与方差齐性检验）、多指标比较（FDR 校正）、逻辑回归（OR + 森林图）、生存分析（KM / log-rank / Cox）、相关性分析与 ROC/AUC。',
]:
    bullet(line)

heading('三、演示步骤（约 5 分钟）')
for index, line in enumerate([
    '打开网址，点击右上角「登录」，输入上面的密码进入。',
    '进入「序列分析」→ 点「加载鸟类 COX1」→ 勾选「已检查输入与来源」→ 运行序列统计，查看 5 条序列的 GC 含量与碱基组成。',
    '切换到「比对与演化」→ 运行，查看比对长度 1551 bp、有效位点 1548、bootstrap 支持率 66% 与 100% 的系统发育树。',
    '进入「恐龙档案馆」，切换类群与标本影像 / 类群线稿 / 3D 骨架三种视图。',
    '进入「统计分析」→ 点左侧示例数据集 → 选择「描述性统计」按性别分组运行，查看 Table 1；也可上传自己的 CSV。',
], 1):
    para(f'{index}. {line}', indent=False)

heading('四、数据与科学边界')
para('本平台严格区分三类内容：')
bullet('真实数据：5 条现代鸟类 COX1 序列来自 NCBI RefSeq，保留 accession 与版本号，输入文件带 SHA256 校验；所有统计量由真实序列计算。')
bullet('资料性数据：99 条恐龙档案为化石与分类资料，不是 DNA 数据，页面明确标注「无可信直接 DNA」。')
bullet('教学模拟：虚拟重建与损伤模拟为参数化模拟，页面标注「教学模拟 / SIMULATION」，不作为研究结论。')

heading('五、技术实现')
for line in [
    '前端：React 19 + TypeScript + Vite，Three.js 展示 DNA 与骨架模型。',
    '后端：FastAPI + SQLAlchemy + Alembic，Biopython 计算遗传距离与邻接法建树，调用 MAFFT 7.526 做多序列比对。',
    '统计：pandas / SciPy / statsmodels / lifelines，覆盖 t 检验、Mann-Whitney、卡方、Fisher、逻辑回归、Kaplan-Meier、Cox 与 ROC。',
    '数据库：PostgreSQL 17；所有分析保存输入哈希、参数与软件版本，结果可导出复现。',
    '部署：阿里云 ECS（Windows Server 2022），单端口 8000 同时提供 API 与前端静态页面。',
]:
    bullet(line)

heading('六、注意事项')
bullet('网站目前为 HTTP，登录密码在公网传输，仅用于课程演示，请勿对外扩散密码。')
bullet('上传的数据集会保存在服务器数据库中，演示结束后如需清理请告知。')
bullet('论文中的全部数字来自上述真实序列的实际运行结果，可在网站「序列分析」中复现。')

doc.save(TARGET / '02 网站说明与演示指南.docx')

# ---------- 提交说明 ----------
readme = f'''GENESIS 课程提交材料
====================

姓名：苏钦晨
学号：102400126
学校：福州大学
日期：2026 年 11 月

一、文件说明
01 论文/            课程论文（Word，可直接打开）
02 论文图表/        论文中的系统发育树、GC 含量、距离热图（PNG，300dpi）
03 网站截图/        网站首页、档案馆、序列分析、演化结果、成果归档、统计分析
04 部署与维护/      服务器部署与回滚说明
05 源代码/          完整源码压缩包（不含依赖与运行数据）

二、网站访问
网址：{URL}
登录密码：{PASSWORD}
说明：公开可浏览，运行分析与上传数据需登录。

三、论文与网站的关系
论文使用网站「序列分析」模块的真实运行结果：
- 数据：5 条 NCBI RefSeq 现代鸟类 COX1 序列
- 比对：MAFFT 7.526，1551 bp，1548 个有效位点
- 距离：p-distance，0.1279–0.1789
- 建树：邻接法（NJ）+ 200 次 bootstrap，支持率 66% / 100%

四、复现方式
打开网站 → 序列分析 → 加载鸟类 COX1 → 勾选确认 → 运行序列统计；
再切换到「比对与演化」运行，即可得到论文中的全部数值与树。
'''
(TARGET / '00 提交说明.txt').write_text(readme, encoding='utf-8-sig')

print('target:', TARGET)
for path in sorted(TARGET.rglob('*')):
    if path.is_file():
        print(' ', path.relative_to(TARGET), round(path.stat().st_size / 1024, 1), 'KB')

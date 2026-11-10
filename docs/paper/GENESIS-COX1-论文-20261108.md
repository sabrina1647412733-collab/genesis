# 基于线粒体 COX1 基因的现代鸟类序列差异与系统发育分析

## ——以 GENESIS 可复现分析平台为例
**摘要**　目的：以 5 种现代鸟类线粒体细胞色素 c 氧化酶亚基 I（COX1）基因完整编码区为材料，检验 GENESIS 平台从多序列比对、遗传距离计算到系统发育重建与 bootstrap 支持度评估的完整流程，并讨论单基因标记在鸟类系统发育分析中的适用边界。方法：从 NCBI RefSeq 获取鸡（Gallus gallus）、绿头鸭（Anas platyrhynchos）、秃鼻乌鸦（Corvus frugilegus）、斑胸草雀（Taeniopygia guttata）与鸵鸟（Struthio camelus）的 COX1 序列，经 MAFFT v7.526 比对，采用全局完整删除策略保留 1,548 个共同有效位点；以 p-distance 计算成对遗传距离，邻接法（NJ）构建无根树，并进行 200 次列重抽样 bootstrap。结果：比对长度 1,551 bp，有效位点 1,548 个，其中保守位点 1,094 个、变异位点 454 个（变异率 29.3%）；成对 p-distance 为 0.1279–0.1789，均值 0.1687；NJ 树分别以 66% 与 100% 的 bootstrap 支持率聚出（鸡，绿头鸭）和（斑胸草雀，秃鼻乌鸦）两个簇，鸵鸟位于最外侧分支。结论：拓扑结构与 Galloanserae、Passeriformes 及古颚类的已知系统发育关系一致，说明该流程可用于教学演示与初步分析；但受单基因、5 个分类单元、p-distance 模型与无外群设计限制，结论仅适用于本数据集，不足以支持物种树重建或分类修订。
**关键词**　线粒体 DNA；COX1；系统发育；邻接法；bootstrap；可复现分析

## 1 引言
鸟类是现存脊椎动物中多样性最高的类群之一。近十余年，全基因组数据显著修订了鸟类高级阶元的系统发育框架，确立古颚类（Palaeognathae）与今颚类（Neognathae）的基部划分，并在今颚类内部识别出 Galloanserae 与 Neoaves 两大分支（Jarvis et al., 2014; Prum et al., 2015）。然而在本科教学、野外初步鉴定与小规模验证性分析中，单基因标记仍因其获取成本低、实验流程成熟而被广泛使用。
线粒体细胞色素 c 氧化酶亚基 I（COX1）基因是国际条形码计划推荐的动物 DNA 条形码标准标记（Hebert et al., 2003）。该基因编码蛋白、进化速率适中、缺乏重组且普遍存在通用引物，适合在属、种及近缘属水平上比较；但其为母系遗传的单基因标记，其基因树未必与物种树一致，且在远缘类群间可能受到替换饱和的影响。
与此同时，分析的可复现性已成为方法学审稿的常规要求：输入序列版本、比对参数、替代模型、建树方法与支持度评估方式都应可追溯。本研究以 GENESIS 平台为例，完整记录从原始序列到系统发育树的每一步，并对结果的解释边界作出说明。

## 2 材料与方法

### 2.1 数据来源
5 条 COX1 序列均于 2026 年 11 月 4 日从 NCBI RefSeq 获取，保留 accession 与版本号（表 1）。序列为完整 COX1 编码区，长度 1,548–1,551 bp。数据集原始 FASTA 文件的 SHA256 为 aea85a05f95212fc20f9ad4a44b8fd89…，完整值随分析结果一并保存，用于校验输入未被修改。

### 2.2 多序列比对
使用 MAFFT v7.526（2024/Apr/26）以 --auto --inputorder 参数进行比对。比对后总长 1,551 bp。采用全局完整删除（global complete deletion）策略：任一序列在该位点为 N 或空位时，该列在所有序列中一并剔除，最终保留 1,548 个共同有效位点（排除 3 列）。该策略保证所有成对距离基于同一组位点计算，代价是损失少量信息。

### 2.3 遗传距离
采用 p-distance，即两条序列在共同有效位点上的差异位点数除以有效位点总数。该距离不校正多次替换、转换/颠换偏好与位点间速率异质性，属于最基础的遗传距离度量。

### 2.4 系统发育重建
采用邻接法（Neighbor-Joining, NJ；Saitou & Nei, 1987）构建无根树，距离矩阵由 p-distance 给出，建树在 Biopython 中实现。未设外群，因此不推断树根位置与演化方向。

### 2.5 Bootstrap 支持度
对 1,548 个比对列进行 200 次有放回重抽样，每次重建 NJ 树，统计每个二分划（bipartition）在重抽样树中出现的频率，作为该分支的支持率。需要说明的是，该做法只评估比对列抽样带来的不确定性，不评估比对本身（如比对参数选择）的不确定性。

### 2.6 分析平台与可复现性
GENESIS 采用 React 19 + TypeScript 构建前端、FastAPI + SQLAlchemy + Biopython 构建后端，平台已部署于 http://47.114.60.34:8000（阿里云 ECS，Windows Server 2022，单端口同时提供 API 与页面），可在浏览器直接访问。
序列比对调用本地 MAFFT 7.526。每次分析保存输入哈希、参数、软件版本与结果文件，结果可导出为 CSV、Newick、比对 FASTA 与完整 JSON，保证同一输入可重复得到同一输出。

## 3 结果

### 3.1 序列组成
五条序列长度接近（1,548–1,551 bp），GC 含量为 45.52%–50.48%（表 1、图 2），均未检测到 N。绿头鸭 GC 含量最高（50.48%），鸵鸟最低（45.52%），整体符合鸟类线粒体基因组 AT 偏好的特征。

### 3.2 比对与变异
比对总长 1,551 bp，剔除 3 个含空位或 N 的列后保留 1,548 个有效位点。其中保守位点 1,094 个，变异位点 454 个，变异率为 29.3%。变异位点比例适中，说明该区段在属间比较中具有足够信息量；但本研究未进行替换饱和检验（如 Iss 指数），不能据此排除饱和的影响。

### 3.3 遗传距离
成对 p-distance 介于 0.1279 与 0.1789 之间，均值 0.1687（表 2、图 3）。最小距离出现在秃鼻乌鸦与斑胸草雀之间（0.1279），其次为二者分别与鸡、鸭之间的距离（约 0.162–0.179）；鸵鸟与其他四者的距离为 0.1621–0.1789。整体距离范围较窄，提示 COX1 在目级及以上阶元的区分能力有限。

### 3.4 系统发育关系
NJ 树（图 1）将五条序列分为三个分支：鸡与绿头鸭聚为一簇，bootstrap 支持率为 66%；斑胸草雀与秃鼻乌鸦聚为一簇，支持率为 100%；鸵鸟单独位于最外侧。该拓扑结构与鸟类已知的系统发育关系一致：鸡与鸭同属 Galloanserae，斑胸草雀与秃鼻乌鸦同属 Passeriformes（Neoaves），而鸵鸟属于古颚类，是今颚类的外群。

### 3.5 平台界面与操作流程
GENESIS 的界面围绕「输入—校验—运行—归档」四个环节设计。序列分析页（图 4）左侧为输入概览与最近实验，中部为 FASTA 编辑区与碱基条带预览，右侧为运行参数、输入限制与科学边界说明；运行完成后进入结果页（图 5），展示比对长度、有效位点、保守/变异位点、bootstrap 支持度及可导出的系统发育树；研究成果页（图 6）按时间列出全部实验记录，任一历史结果均可重新打开。界面所显示的数值全部来自后端实际计算，前端不做模拟或近似。

## 4 讨论

### 4.1 拓扑结构的生物学解释
本研究得到的三个分支与形态学、分子系统学的主流结论一致，说明 COX1 在本数据集的分类单元组合下能够恢复较高级阶元的亲缘关系。两簇支持率差异明显：Passeriformes 簇为 100%，Galloanserae 簇为 66%。前者两物种同目，序列高度相似；后者两物种虽同属 Galloanserae，但目间分化较深、内部枝长较短，且仅 5 个分类单元时 bootstrap 方差较大，因此 66% 只能视为中等支持，需增加分类单元进一步验证。

### 4.2 方法学局限
第一，样本量。5 个分类单元无法代表鸟类多样性，且每个目仅取 1–2 个代表，枝长估计与支持率都容易受个别序列影响。第二，模型。p-distance 未校正多次替换与速率异质性，在分化时间较深的类群间可能低估真实距离；更严谨的做法是进行核苷酸替换模型选择（如 jModelTest）并采用最大似然法或贝叶斯推断。第三，定根。未设外群，树为无根树，不能推断祖先—后代方向。第四，支持度。本文 bootstrap 仅重抽样比对列，不评估比对参数的不确定性；100% 的支持率不应被解读为“物种关系已确定”。

### 4.3 平台的可复现性价值
本研究的每一步都可由原始 FASTA 与记录的参数复现：输入哈希保证数据未被篡改，MAFFT 版本与参数、距离模型、建树方法与 bootstrap 次数均随结果保存。相比手工记录，这种“参数—结果—哈希”绑定的方式更符合当前方法学期刊对可复现性的要求，也便于教学时追溯错误来源。

## 5 结论
本研究基于 5 条真实的现代鸟类 COX1 序列，完成了从比对、遗传距离计算到 NJ 建树与 bootstrap 评估的完整分析。结果显示 1,548 个有效位点中变异位点占 29.3%，成对 p-distance 为 0.1279–0.1789，拓扑结构（Galloanserae、Passeriformes、古颚类）与已知鸟类系统发育关系一致。研究同时表明，单基因、小样本与基础距离模型不足以支持物种树重建或分类修订；相关结论仅适用于本数据集，后续工作应增加分类单元、引入外群并采用模型化的建树方法。

## 参考文献
1. Hebert P D N, Cywinska A, Ball S L, et al. Biological identifications through DNA barcodes[J]. Proceedings of the Royal Society B, 2003, 270(1512): 313–321.
2. Jarvis E D, Mirarab S, Aberer A J, et al. Whole-genome analyses resolve early branches in the tree of life of modern birds[J]. Science, 2014, 346(6215): 1320–1331.
3. Katoh K, Standley D M. MAFFT multiple sequence alignment software version 7: improvements in performance and usability[J]. Molecular Biology and Evolution, 2013, 30(4): 772–780.
4. Prum R O, Berv J S, Dornburg A, et al. A comprehensive phylogeny of birds (Aves) using targeted next-generation DNA sequencing[J]. Nature, 2015, 526(7574): 569–573.
5. Saitou N, Nei M. The neighbor-joining method: a new method for reconstructing phylogenetic trees[J]. Molecular Biology and Evolution, 1987, 4(4): 406–425.
6. Tamura K, Stecher G, Kumar S. MEGA11: Molecular Evolutionary Genetics Analysis version 11[J]. Molecular Biology and Evolution, 2021, 38(7): 3022–3027.

## 附录 A　复现步骤
1. 加载「鸟类 COX1」数据集
2. 运行序列统计
3. 运行比对与演化（MAFFT 7.526 / p-distance / NJ / 200 次 bootstrap）
4. 导出 Newick、比对 FASTA、距离 CSV 与实验 JSON

输入 FASTA SHA256：`aea85a05f95212fc20f9ad4a44b8fd899803de1d3ba4dd172ac7fc2acd9cd5a4`

## 附录 B　数据可用性

全部序列来自 NCBI RefSeq 公共数据库，accession 见表 1；分析代码与参数随 GENESIS 项目归档。本文所有统计量均由上述真实序列计算得到，未使用模拟或合成数据。

## 附录 C　网站使用说明

网站地址：http://47.114.60.34:8000

1. 浏览器打开上述地址，使用课程提供的访问密码登录（首次可注册账号，第一个账号为管理员）。
2. 序列分析 → 加载鸟类 COX1 → 勾选确认 → 运行序列统计；切换到「比对与演化」运行 MAFFT / p-distance / NJ。
3. 恐龙档案馆：按类群浏览 99 条档案，可切换标本影像 / 类群线稿 / 3D 骨架。
4. 虚拟重建：教学模拟，不代表真实恐龙 DNA。
5. 研究成果：查看历史实验，导出 CSV / Newick / 比对 FASTA / JSON。
6. 统计分析：上传 CSV，可做 Table 1、组间比较、FDR、逻辑回归、生存分析与 ROC。

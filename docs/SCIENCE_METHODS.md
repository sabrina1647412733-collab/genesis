# 科学方法与边界

真实序列来自 NCBI RefSeq 线粒体 GenBank 记录。data/manifests/birds_cox1.json 保存确切 accession 版本、物种、基因、位置、提取时间及哈希；保存原始记录以便复查。

五种鸟类为 Gallus gallus、Anas platyrhynchos、Corvus frugilegus、Taeniopygia guttata、Struthio camelus。脚本依据 COX1 CDS 注释提取并检查 Aves 分类，未独立验证数据库物种鉴定。使用完整 CDS，含终止密码子，未执行密码子模型；正式论文需人工核查编码框、比对与取样设计。

GC% = (G+C)/(A+C+G+T)*100；N 不在分母中，全 N 的 GC 为 null。

MAFFT 实际运行参数：--auto --thread 1 --inputorder。使用内部 seq_N 标识，原始名称单独映射。最多 16 条、每条 50–5000 bp，最长/最短 <=1.5；用户确认同源性，长度检查不能代替同源性判断。超时 120 秒；同时仅一个 MAFFT 任务。

p-distance 采用全局完整删除：只使用所有样本均为 A/C/G/T 的列，距离为差异位点数/共同有效位点数，不校正多重替换。NJ 使用 Biopython DistanceTreeConstructor().nj。无根、无 bootstrap；基因树不是完整物种树。负枝长保留并提示。

SVG 为树拓扑图，横向距离不表示枝长。精确枝长见 Newick。无数据时不生成科研指标。用户上传来源未经核验；仅输入哈希与缓存匹配时，演化结果附加已核验来源清单。当前输入、任务、结果快照和文件元数据保存在 PostgreSQL，原始 FASTA 与成果保存在持久化文件目录；可从研究档案重新打开。

恐龙档案参考伦敦自然历史博物馆 Dino Directory 六个属页面，属级概述不等于种级标本测年。未复制馆藏图片。非鸟类恐龙无可靠验证的直接 DNA 序列。

工具资料：[MAFFT](https://mafft.ddbj.nig.ac.jp/alignment/software/)、[Biopython](https://biopython.org/wiki/Phylo)。

### 模拟 v2 指标

accuracy_on_called_sites 仅在参考与共识均为 A/C/G/T 的位点上计算；参考 N 没有可验证真值，不纳入分母。无可评估位点时为 null。coverage_fraction 是有有效碱基投票的位点占比；read_coverage_fraction 是实际模拟片段覆盖的位点占比，二者在含 N 参考时可以不同。correct_fraction_all_sites 是全体参考长度中的正确碱基占比，不是忽略未知后的准确率。旧 v1 结果保留原算法版本，不重写历史。

树图提供原始枝长与仅拓扑两种模式。枝长为 NJ 输出的 p-distance 单位，不是时间或校准替换率；负枝长保留，绘图锚点不代表祖先。

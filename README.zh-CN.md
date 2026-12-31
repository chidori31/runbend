# Runbend

**六个并行任务合计少跑了 172 秒，为什么整个工作流只缩短了 51 秒？**

Runbend 用一次已完成的 GitHub Actions 运行记录来模拟优化效果。选中一个任务（job）或步骤（step），缩短它的耗时，看看整个工作流能提前多久结束。你也可以给定目标时间，找出任务耗时削减总量最小的方案。

[**用 Vite 的数据试一试**](https://chidori31.github.io/runbend/#demo=vite&step=Test+serve&cut=50) · [下载离线版 HTML](https://github.com/chidori31/runbend/releases/latest/download/runbend.html) · [English](README.md) · [По-русски](README.ru.md)

## 省下的时间去哪儿了？

[Vite 的这次 CI](https://github.com/vitejs/vite/actions/runs/52150544006/attempts/1) 用了 6 分 16 秒。六个任务都执行了 `Test serve`。把这个步骤的耗时减半，六个任务合计少跑 172 秒。其中最晚完成的 macOS 任务只少跑了 51 秒（102 秒降到 51 秒）。其他任务即使提前完成，最后的检查也得等它。

点击表格中的任一方案，可以在浏览器里查看时间线。每次模拟都从同一份记录开始。

| 将哪些耗时减半 | 各任务合计减少 | 整个工作流提前结束 | 预计总耗时 |
| --- | ---: | ---: | ---: |
| [Windows 上的整个任务](https://chidori31.github.io/runbend/#demo=vite&job=161260266313&cut=50) | 98 秒 | 0 秒 | 6:16 |
| [六个任务中的 `Test serve`](https://chidori31.github.io/runbend/#demo=vite&step=Test+serve&cut=50) | 172 秒 | 51 秒 | 5:25 |
| [macOS 上的整个任务](https://chidori31.github.io/runbend/#demo=vite&job=161260266265&cut=50) | 177 秒 | 158 秒 | 3:38 |
| [macOS 和 Windows 上的两个任务](https://chidori31.github.io/runbend/#demo=vite&job=161260266265,161260266313&cut=50) | 275 秒 | 177 秒 | 3:19 |

[![单独将 Windows 任务耗时减半，整个工作流仍需 6 分 16 秒。单独将 macOS 任务耗时减半，预计只需 3 分 38 秒。](docs/compare.png)](https://chidori31.github.io/runbend/#demo=vite&job=161260266265&cut=50&a_job=161260266313&a_cut=50)

**手算一下 3:38。** macOS 任务从第 15 秒开始，原本耗时 354 秒。减半后，它在第 192 秒（3:12）完成。此时 Windows 要到 3:31 才能完成，再等 3 秒，最后的检查运行 4 秒，合计 3:38。继续单独优化 macOS 已经无法缩短总耗时。

## 下次运行还会这样吗？

在[随后 11 次可比的运行](https://chidori31.github.io/runbend/series/zh/)中，单独把 macOS 任务耗时减半，预计能让 9 次运行提前结束，节省时间的中位数为 52 秒，另外 2 次没有收益。把六个任务中的 [`Test serve` 耗时减半](https://chidori31.github.io/runbend/series/zh/#step)，11 次都能提前结束，每次节省 31 到 46 秒，中位数为 40 秒。

[**再看 13 次运行 →**](https://chidori31.github.io/runbend/series/zh/#chart-34863-step-50) 这 13 次运行中，缩短公共步骤的耗时每次都有帮助。其中有 7 次，将整个 macOS 任务的耗时减半能节省更多时间。在[第 34863 次运行](https://chidori31.github.io/runbend/series/zh/#work-34863-mac-50)中，优化 macOS 之后，使用 Node 20 的 Ubuntu 任务决定了何时能完成。[结果与数据（英文）](docs/series/later.md)

[**为什么少运行 105 秒，CI 却没有提前结束？**](https://chidori31.github.io/runbend/series/zh/#work) 在第 34840 次运行中，CI 仍需等待 Windows，整个流程仍耗时 4 分 30 秒。将每个任务的运行时间分别向上取整到分钟后再求和，总量从 23 分钟降至 21 分钟。可以查看哪些任务决定了结束时间，并为节省的分钟设置权重。

这里按步骤名精确匹配。另一个步骤 `Test serve (bundled dev)` 不在计算范围内。[样本筛选方法、原始数据和每次的结果](docs/series/)

## 分析自己的工作流

[**粘贴一个公开的运行链接，比较多种优化方案 →**](https://chidori31.github.io/runbend/rank/zh/) 选择一次首次尝试即成功的运行。浏览器将直接向 GitHub 查询同一工作流的历史，比较任务名称和依赖关系匹配的 2 至 5 次运行。可以按提前结束的次数或节省时间的中位数排序。支持下载全部快照，供离线复核。[筛选规则与实例](docs/ranking.md)

1. 打开 [Runbend](https://chidori31.github.io/runbend/)，点 **Load run**，粘贴一次已完成的公开运行的 GitHub Actions 链接。也可以点 **Local file** 载入本地快照。
2. 点选一个任务或步骤，调整耗时缩减比例。点 **Pin result** 保留方案 A，再试方案 B。两个方案都使用原始耗时。
3. 如果有明确的时间目标，点 **Target time** 并锁定无法优化的任务。[在这个 4 分钟的示例里](https://chidori31.github.io/runbend/#demo=vite&target=240&cap=50&a_step=Test+serve&a_cut=50)，方案 B 从两个任务合计减去 136 秒，比方案 A 少减 36 秒，工作流却能早 85 秒结束。
4. 点 **Copy report** 复制 Markdown 表格。**Export** 可以导出 PNG 和交互式 HTML，选择 **Timing snapshot** 可以保存原始 JSON 快照。收集 2 到 40 份快照后，到[多次运行对比页](https://chidori31.github.io/runbend/series/zh/#start)一起打开。点 **比较优化方案**，再选一行查看每次运行预计节省的时间。文件只在当前标签页中处理。在 **如何获取快照？** 中可以下载示例 JSON 和离线版页面。

界面使用英文。演示无需登录。加载公开链接时，浏览器会直接请求 GitHub API。本地快照只在浏览器中处理。分享链接会包含公开运行的地址、所选步骤名和实验参数。请勿公开私有仓库的快照或报告。

**想隐藏任务名再分享结果？** 点 **Export → Preview without names**，检查用编号替换任务名和步骤名后的副本，再点 **Copy report** 或 **Export**。点 **Back to original** 可返回原来的对比。命令行可用 [`--mask-names`](docs/cli.md#share-one-run-without-names)。副本保留了耗时和依赖关系，仍可能暴露项目特征。编号仅对本次运行有效，比较多次运行时请使用原始快照。

## 离线复现

下载 [runbend.mjs](https://github.com/chidori31/runbend/releases/latest/download/runbend.mjs)，用 Node.js 22.18 或更高版本在文件所在目录运行。以下命令使用内置数据，无需联网。

```sh
node runbend.mjs --demo --step "Test serve" --vs --target 4m --markdown
node runbend.mjs --series --demo
node runbend.mjs --series --demo --job "Build&Test: node-26, macos-latest" --explain
node runbend.mjs --series --demo --step "Test serve" --csv
```

第一条命令比较单次运行的两种方案。第二条列出 11 次运行共有的任务名和步骤名。第三条列出哪些任务影响结束时间、缩短耗时的任务有多少时间余量，以及运行器分钟数如何变化。最后一条输出 CSV，其中 `work_cut_s` 是各任务削减的总秒数，`saved_s` 是整个工作流节省的秒数。

Runbend 根据工作流中的 `needs` 重建依赖关系，保持各起始任务的开始时间和已观察到的等待间隔不变。所有结果都是基于已有记录的估算。实际收益还会受缓存、运行器排队和并发限制的影响。优化后请用新的运行记录验证。

[命令行指南](docs/cli.md) · [快照格式](docs/snapshot.md) · [GitHub Action](docs/action.md) · [算法说明](docs/solver.md) · [参与贡献](CONTRIBUTING.md) · [MIT 许可证](LICENSE)

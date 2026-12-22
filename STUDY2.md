# YIERBUBU 代码流程学习笔记（第二轮，精简重做依据）

上游 RedIce007/YIERBUBU（MIT），Rust + Tauri v2 + TypeScript Canvas 2D。
本地只读克隆 `~/workspace/yierbubu-src`，改造在 fork。前端约 27.8k 行 TS，
Rust 约 6.7k 行。核心管线只有一条，其余全是挂在它上面的互动花活。

## 数据流总览

```
全局输入(Rust Raw Input 钩子)
  → Tauri 事件 "pet-input" {kind: backgroundKey|mouse|mouseButton|activity|reset}
  → 前端 main.ts 单状态机（按键深度 / 鼠标位移 / 按钮深度 / 活动时间）
  → 每帧 rAF: 更新深度动画 → 选角色帧/姿势 → Canvas 绘制
      绘制顺序: 角色(键盘后沿裁剪) → 键盘(透视投影) → 鼠标 → 键帽投影弹起
```

## 1. 输入钩子（src-tauri/src/pet_input.rs + pet_input/windows.rs）

- Windows 用 Raw Input（RIDEV_INPUTSINK）注册键盘+鼠标，消息专用窗口接收，
  不抢焦点、不记录内容；只上报键码 code（scancode→KeyCode→DOM code 名）、
  鼠标相对位移 dx/dy（16ms 合并节流）、鼠标按钮 down/up。
- 前台按键（桌宠自己有焦点时）钩子不报，由 DOM keydown 处理，避免双报；
  后台释放仍上报，保证长按松开能收尾。
- 会话切换/锁屏/睡眠/设备拔出 → Reset 事件，前端清状态防卡键。
- 对外只依赖一个开关 `Desktop::input_enabled()`（暂停时丢弃输入）。
- 事件经 `app.emit_to(window "main", "pet-input", PetAction)` 发前端，
  PetAction 是 serde tagged enum，前端按 kind 分发。

## 2. 状态机（src/main.ts，2866 行——精简的主要对象）

核心状态其实很少：
- `depths: Map<KeyPlacement, number>` 每键按下深度 0..1，按下约 0.098s 压到底、
  松开约 0.14s 回弹；深度直接驱动键帽下沉+高亮。
- 鼠标位置：dx/dy 累积在 home 点 ±10/±12 的小垫区内，闲置回 home；
  按钮深度 left/right/middle 同样 0..1 动画。
- 活动判定：打字中（末键后 450ms）、用鼠标中（末动后 350ms）、
  长闲置（分钟级）→ 睡觉/随机小动作。
- 其余两千多行是：双角色交接、捏脸揉头手势、钓鱼/化妆/吃东西等
  idle 动作调度、耳机/音乐、休息提醒、角色包运行时——全部可删。

## 3. 键盘投影与键帽反馈（src/keyboard.ts，1080 行——保留）

- 87/98/104/108 配列按标准键宽单位排布，label+code 一一对应；
  每键有 normal/reversed 两套位置，devicesFacePet=true 时键盘面向宠物
  （空格排靠宠物、键位左右镜像），这是用户认可的 v2 朝向。
- 3D 透视矩阵把键盘平面投影到 600×500 场景；键帽绘制 = 侧壁+上表面+字，
  按下时上表面带字下移、填充换 pressed 色、内高亮——反馈在键帽内部。
- 静态键盘层离屏缓存，只重绘深度变化的键，性能好。
- keyProjection.ts：按键时键帽克隆图在原键位上方弹性弹起+光锥，890ms 消失，
  最多 6 个并发——就是视频里"键帽弹起来"的效果，保留。

## 4. 鼠标反馈（src/mouse.ts，389 行——保留）

- Path2D 机身+左右键区+滚轮，粉色；home 在键盘左侧（87 配列 x=64,y=395）。
- devicesFacePet 时旋转 π+深度角：滚轮端朝外（远离小熊）、握持端朝小熊。
- 按钮深度驱动左右键区高亮；点击压扁弹簧（squash）回弹；点击光效可选。

## 5. 角色动画管线（src/bearScene.ts 1666 行 + 一堆动作模块——只留吉祥物层）

- 原版角色是矢量 Path2D + 程序化手臂（posePaw 肩锚点→目标点曲线变形），
  灵动来自手臂实时变形；但用户已明确不要手臂接触键盘/鼠标，
  角色改用 24 张抠图帧当吉祥物摆动作（cutouts v2 已验证布局）：
  bearToScene 矩阵 translate(keyboardCenterX-7,318).scale(2).translate(-120,-150)，
  帧图画在 bear 坐标 (12.5,2,215,215)，键盘后沿 clipAboveKeyboard 裁下半身。
- 帧选择：待机抱枕/歪头/眨眼、打字点头、用鼠标侧身看、闲置随机小动作、
  长闲置睡觉+z、点击挥手；帧间 150ms 淡入淡出，底部锚点对齐不跳位。
- 灵动层（v3/v4 验证）：弹簧 squash&stretch/lean/bob/pop，欠阻尼回弹，
  打字每键点头弹跳、鼠标速度驱动倾斜、动作 pop-in、呼吸摇摆；
  幅度钳制（v4 收了三分之一，用户认可的克制版）。

## 6. 窗口/托盘/设置（src-tauri/src/desktop.rs 4381 行——只留骨架）

- 主窗 transparent/decorations:false/alwaysOnTop/shadow:false；
  关窗隐藏到托盘后台运行；托盘菜单显示/隐藏、鼠标穿透、设置、退出。
- 鼠标穿透 = set_ignore_cursor_events(true)，托盘可切回。
- 开机自启、缩放（改窗口逻辑尺寸）、位置记忆、设置持久化 JSON。
- 其余（角色包安装、更新器、游戏模式、音乐监控、宠物菜单窗）全部可删。

## 精简方案（simple-v1 分支）

保留：pet_input 钩子、keyboard.ts、mouse.ts、keyProjection.ts（Canvas 路）、
drawUtils 基础工具、抠图吉祥物+弹簧灵动、托盘/穿透/后台/自启/缩放/拖动。
删除：双角色与角色切换、.ybpack 角色包、捏脸/揉头/化妆/钓鱼/吃喝/拉伸/
耳机/音乐/休息提醒/更新器/宠物菜单/游戏模式等一切非核心互动。
前端重写为单状态机 main.ts + bear.ts；Rust 重写为最小 desktop.rs。
布局参数与 cutouts v2 完全一致（场景 600×500、87 配列、devicesFacePet、
鼠标 home 左侧、bearToScene 不变），不改构图。

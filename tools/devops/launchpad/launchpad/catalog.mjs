import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const GITHUB_ROOT = process.env.GITHUB_ROOT || path.resolve(REPO_ROOT, '..', '..');
export const WORKTREES_ROOT = path.resolve(process.env.GODOT_WORKTREES_ROOT || path.resolve(GITHUB_ROOT, 'GoDotProjects-worktrees'));
export const GODOT_PROJECTS_ROOT = path.resolve(process.env.GODOT_PROJECTS_ROOT || path.resolve(GITHUB_ROOT, 'GoDotProjects'));

export const ENGINE_BINARIES = [
  {
    id: 'godot-4.7.2',
    name: 'Godot 4.7.2 Stable',
    shortName: 'Godot 4.7.2',
    version: '4.7.2',
    guiPath: `${GODOT_PROJECTS_ROOT}\\Godot_v4.7.2-stable_win64.exe`,
    consolePath: `${GODOT_PROJECTS_ROOT}\\Godot_v4.7.2-stable_win64_console.exe`,
    tags: ['stable', 'default'],
  },
  {
    id: 'godot-4.8-ms',
    name: 'Godot 4.8 MotionStudio Fork',
    shortName: 'Godot 4.8 MS',
    version: '4.8-ms',
    guiPath: `${WORKTREES_ROOT}\\Godot-Refactoring-MotionStudio\\playforge\\motion_studio\\engine\\Godot_v4.8-stable_win64.exe`,
    consolePath: `${WORKTREES_ROOT}\\Godot-Refactoring-MotionStudio\\playforge\\motion_studio\\engine\\Godot_v4.8-stable_win64_console.exe`,
    tags: ['motion-studio', 'fork'],
  },
  {
    id: 'godot-forge-physics',
    name: 'GodotForge (Jolt-Forge Physics)',
    shortName: 'GodotForge',
    version: '4.x-forge',
    guiPath: `${GODOT_PROJECTS_ROOT}\\Godot-PhysicsTest\\dist\\GodotForge.exe`,
    consolePath: `${GODOT_PROJECTS_ROOT}\\Godot-PhysicsTest\\dist\\GodotForge.console.exe`,
    tags: ['physics', 'jolt-forge'],
  },
  {
    id: 'godot-havok-physics',
    name: 'GodotHavok (Havok Physics)',
    shortName: 'GodotHavok',
    version: '4.x-havok',
    guiPath: `${GODOT_PROJECTS_ROOT}\\Godot-PhysicsTest\\dist\\GodotHavok.exe`,
    consolePath: `${GODOT_PROJECTS_ROOT}\\Godot-PhysicsTest\\dist\\GodotHavok.console.exe`,
    tags: ['physics', 'havok'],
  },
  {
    id: 'godot-stock-physics',
    name: 'GodotStock (Stock Jolt Physics)',
    shortName: 'GodotStock',
    version: '4.x-stock',
    guiPath: `${GODOT_PROJECTS_ROOT}\\Godot-PhysicsTest\\dist\\GodotStock.exe`,
    consolePath: `${GODOT_PROJECTS_ROOT}\\Godot-PhysicsTest\\dist\\GodotStock.console.exe`,
    tags: ['physics', 'stock'],
  },
  {
    id: 'forge-godot-editor',
    name: 'Forge-GodotEngine Editor (Custom)',
    shortName: 'Forge Editor',
    version: '4.x-custom',
    guiPath: `${WORKTREES_ROOT}\\Forge-GodotEngine\\bin\\godot.windows.editor.x86_64.exe`,
    consolePath: `${WORKTREES_ROOT}\\Forge-GodotEngine\\bin\\godot.windows.editor.x86_64.console.exe`,
    tags: ['custom', 'editor'],
  },
  {
    id: 'godot-mp-editor',
    name: 'Godot-Refactoring-Multiplayer Editor',
    shortName: 'MP Editor',
    version: '4.x-mp',
    guiPath: `${WORKTREES_ROOT}\\Godot-Refactoring-Multiplayer\\bin\\godot.windows.editor.x86_64.exe`,
    consolePath: `${WORKTREES_ROOT}\\Godot-Refactoring-Multiplayer\\bin\\godot.windows.editor.x86_64.console.exe`,
    tags: ['multiplayer', 'editor'],
  },
];

function pickWorktree(...names) {
  for (const name of names) {
    const candidate = path.join(WORKTREES_ROOT, name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return path.join(WORKTREES_ROOT, names[0]);
}

const MATERIAL_LAB_WORKTREE = pickWorktree('Godot-Refactoring-MaterialLab', 'Godot-Refactoring-FortMaterial');

const MS_GALLERY = `${WORKTREES_ROOT}\\Godot-Refactoring-MotionStudio\\playforge\\motion_studio\\test-results\\separated_gallery`;
const MS_TENNIS = `${WORKTREES_ROOT}\\Godot-Refactoring-MotionStudio\\playforge\\motion_studio\\test-results\\oda_tennis_swap`;
const MAT_SHOTS = `${MATERIAL_LAB_WORKTREE}\\playforge\\material_lab\\results\\report_web\\godot_shots`;
const YEBIS_SHOTS = `${WORKTREES_ROOT}\\Godot-Refactoring-YEBIS\\playforge\\yebis\\docs\\showcase`;
const NPR_SHOTS = `${WORKTREES_ROOT}\\Godot-Refactoring-NPR\\playforge\\yebis\\results`;
const PHYS_SHOTS = `${GODOT_PROJECTS_ROOT}\\Godot-PhysicsTest\\results`;
const HAVOK_SHOTS = `${WORKTREES_ROOT}\\Godot-Refactoring-Physics\\playforge\\physics\\havok_profile\\results\\evidence`;
const CLOTH_SHOTS = `${WORKTREES_ROOT}\\Godot-Refactoring-Cloth\\playforge\\cloth\\tests`;
const ANIM_SHOTS = `${WORKTREES_ROOT}\\Godot-Refactoring-AnimationStudio\\playforge\\animation_studio\\compare\\captures\\final_assets_evidence`;
const RIM_SHOTS = `${GODOT_PROJECTS_ROOT}\\Saved\\Verification\\FrontierColonyGodot\\rworld_evidence`;

export const DEMO_CATALOG = [
  // ========================
  // Godot-Refactoring-* 엔진 데모
  // ========================
  {
    id: 'motion-studio-hero',
    name: 'MotionStudio · Hero',
    category: 'engine',
    subcategory: 'MotionStudio',
    branch: 'Godot-Refactoring-MotionStudio',
    description: '모션 그래프·파쿠르 Hero 샘플 (96클립, 도킹/분리 스튜디오 및 리플레이).',
    projectPath: `${WORKTREES_ROOT}\\Godot-Refactoring-MotionStudio\\playforge\\motion_studio\\samples\\hero`,
    defaultEngineId: 'godot-4.8-ms',
    defaultModeId: 'studio',
    tags: ['Godot 4.8', 'MotionGraph', 'Hero', '3D'],
    preCmd: 'python "..\\..\\tools\\link_samples_addon.py" >nul 2>&1',
    modes: [
      {
        id: 'studio',
        label: 'Studio Editor (Hero.json)',
        desc: 'Godot 4.8 에디터에서 Hero 모션 그래프 바로 열기',
        engineArgs: ['--editor'],
        userArgs: ['--motion=Hero.json'],
      },
      {
        id: 'edit',
        label: 'History Editor (Edit.cmd)',
        desc: 'open_history.gd 스크립트로 Hero.json 편집',
        engineArgs: ['--script', 'res://addons/motion_studio/tools/open_history.gd'],
        userArgs: ['Hero.json'],
      },
      {
        id: 'play',
        label: 'Play Runtime',
        desc: '샘플 프로젝트 직접 실행',
        engineArgs: [],
        userArgs: [],
      },
    ],
    argHints: [
      { flag: '--motion=Hero.json', target: 'user', desc: '오픈할 모션 그래프 JSON 지정' },
    ],
    screenshots: [
      { path: `${MS_GALLERY}\\01_hero_separated_studio.png`, caption: 'Hero Separated Studio' },
      { path: `${MS_GALLERY}\\pie_rhi_hero_Hero.png`, caption: 'Hero PIE RHI Viewport' },
      { path: `${MS_GALLERY}\\editor_01_main_viewport_tab.png`, caption: 'Editor Main Viewport Tab' },
    ],
  },
  {
    id: 'motion-studio-rallyon',
    name: 'MotionStudio · Rally On Tennis',
    category: 'engine',
    subcategory: 'MotionStudio',
    branch: 'Godot-Refactoring-MotionStudio',
    description: 'RallyPlayer vs ODA 1v1 테니스 모션 데모 (Play / Edit / Replay / Studio).',
    projectPath: `${WORKTREES_ROOT}\\Godot-Refactoring-MotionStudio\\playforge\\motion_studio\\samples\\rally_on`,
    defaultEngineId: 'godot-4.8-ms',
    defaultModeId: 'play',
    tags: ['Godot 4.8', 'Tennis', 'MotionStudio', '3D'],
    preCmd: 'python "..\\..\\tools\\link_samples_addon.py" >nul 2>&1',
    modes: [
      {
        id: 'play',
        label: 'Play Tennis Demo',
        desc: 'examples/tennis/main.tscn 플레이 모드',
        scene: 'res://examples/tennis/main.tscn',
        engineArgs: [],
        userArgs: [],
      },
      {
        id: 'studio',
        label: 'Studio Editor (RallyPlayer.json)',
        desc: 'MotionStudio 에디터에서 RallyPlayer 그래프 열기',
        engineArgs: ['--editor'],
        userArgs: ['--motion=RallyPlayer.json'],
      },
      {
        id: 'edit',
        label: 'History Editor',
        desc: 'open_history.gd로 RallyPlayer.json 편집',
        engineArgs: ['--script', 'res://addons/motion_studio/tools/open_history.gd'],
        userArgs: ['RallyPlayer.json'],
      },
      {
        id: 'replay',
        label: 'Replay History',
        desc: 'replay_history.gd로 RallyPlayer 리플레이 실행',
        engineArgs: ['--script', 'res://addons/motion_studio/tools/replay_history.gd'],
        userArgs: ['RallyPlayer.json'],
      },
    ],
    argHints: [
      { flag: '--motion=RallyPlayer.json', target: 'user', desc: 'RallyPlayer 모션 그래프 지정' },
    ],
    screenshots: [
      { path: `${MS_TENNIS}\\1v1_Split.png`, caption: '1v1 Split View (RallyPlayer vs ODA)' },
      { path: `${MS_TENNIS}\\1v1_Smash.png`, caption: '1v1 Smash Action' },
      { path: `${MS_GALLERY}\\04_rally_on_separated_studio.png`, caption: 'Rally On Separated Studio' },
    ],
  },
  {
    id: 'motion-studio-ninja',
    name: 'MotionStudio · Ninja',
    category: 'engine',
    subcategory: 'MotionStudio',
    branch: 'Godot-Refactoring-MotionStudio',
    description: 'Ninja 캐릭터 모션 그래프 샘플 프로젝트.',
    projectPath: `${WORKTREES_ROOT}\\Godot-Refactoring-MotionStudio\\playforge\\motion_studio\\samples\\ninja`,
    defaultEngineId: 'godot-4.8-ms',
    defaultModeId: 'studio',
    tags: ['Godot 4.8', 'MotionGraph', 'Ninja'],
    preCmd: 'python "..\\..\\tools\\link_samples_addon.py" >nul 2>&1',
    modes: [
      { id: 'studio', label: 'Studio Editor (Ninja.json)', desc: 'Ninja.json 모션 스튜디오 열기', engineArgs: ['--editor'], userArgs: ['--motion=Ninja.json'] },
      { id: 'edit', label: 'History Editor', desc: 'open_history.gd 실행', engineArgs: ['--script', 'res://addons/motion_studio/tools/open_history.gd'], userArgs: ['Ninja.json'] },
      { id: 'play', label: 'Play Runtime', desc: '샘플 실행', engineArgs: [], userArgs: [] },
    ],
    argHints: [{ flag: '--motion=Ninja.json', target: 'user', desc: 'Ninja 모션 파일' }],
    screenshots: [
      { path: `${MS_GALLERY}\\02_ninja_separated_studio.png`, caption: 'Ninja Separated Studio' },
    ],
  },
  {
    id: 'motion-studio-soldier',
    name: 'MotionStudio · Soldier',
    category: 'engine',
    subcategory: 'MotionStudio',
    branch: 'Godot-Refactoring-MotionStudio',
    description: 'Soldier 114-bone 모션 그래프 & 무기 조준 샘플.',
    projectPath: `${WORKTREES_ROOT}\\Godot-Refactoring-MotionStudio\\playforge\\motion_studio\\samples\\soldier`,
    defaultEngineId: 'godot-4.8-ms',
    defaultModeId: 'studio',
    tags: ['Godot 4.8', 'MotionGraph', 'Soldier'],
    preCmd: 'python "..\\..\\tools\\link_samples_addon.py" >nul 2>&1',
    modes: [
      { id: 'studio', label: 'Studio Editor (Soldier.json)', desc: 'Soldier.json 모션 스튜디오 열기', engineArgs: ['--editor'], userArgs: ['--motion=Soldier.json'] },
      { id: 'edit', label: 'History Editor', desc: 'open_history.gd 실행', engineArgs: ['--script', 'res://addons/motion_studio/tools/open_history.gd'], userArgs: ['Soldier.json'] },
      { id: 'play', label: 'Play Runtime', desc: '샘플 실행', engineArgs: [], userArgs: [] },
    ],
    argHints: [{ flag: '--motion=Soldier.json', target: 'user', desc: 'Soldier 모션 파일' }],
    screenshots: [
      { path: `${MS_GALLERY}\\03_soldier_separated_studio.png`, caption: 'Soldier Separated Studio' },
    ],
  },
  {
    id: 'motion-studio-havok',
    name: 'MotionStudio · Havok Demos',
    category: 'engine',
    subcategory: 'MotionStudio',
    branch: 'Godot-Refactoring-MotionStudio',
    description: 'Havok Behavior 연동 모션 그래프 데모 모음.',
    projectPath: `${WORKTREES_ROOT}\\Godot-Refactoring-MotionStudio\\playforge\\motion_studio\\samples\\havok_demos`,
    defaultEngineId: 'godot-4.8-ms',
    defaultModeId: 'studio',
    tags: ['Godot 4.8', 'Havok', 'MotionGraph'],
    preCmd: 'python "..\\..\\tools\\link_samples_addon.py" >nul 2>&1',
    modes: [
      { id: 'studio', label: 'Studio Editor', desc: 'Havok Demos 스튜디오 에디터 열기', engineArgs: ['--editor'], userArgs: [] },
      { id: 'play', label: 'Play Runtime', desc: '샘플 직접 실행', engineArgs: [], userArgs: [] },
    ],
    argHints: [],
    screenshots: [
      { path: `${MS_GALLERY}\\05_havok_demos_separated_studio.png`, caption: 'Havok Demos Separated Studio' },
    ],
  },
  {
    id: 'motion-studio-hub',
    name: 'MotionStudio · Core Hub',
    category: 'engine',
    subcategory: 'MotionStudio',
    branch: 'Godot-Refactoring-MotionStudio',
    description: 'MotionStudio 애드온 본체 (도킹/언독 뷰포트, 멀티 창 편집기).',
    projectPath: `${WORKTREES_ROOT}\\Godot-Refactoring-MotionStudio\\playforge\\motion_studio`,
    defaultEngineId: 'godot-4.8-ms',
    defaultModeId: 'editor',
    tags: ['Godot 4.8', 'Editor', 'Addon'],
    modes: [
      { id: 'editor', label: 'Godot 4.8 Editor', desc: 'MotionStudio 코어 프로젝트 에디터 실행', engineArgs: ['--editor'], userArgs: [] },
      { id: 'play', label: 'Run Project', desc: '기본 씬 실행', engineArgs: [], userArgs: [] },
    ],
    argHints: [],
    screenshots: [
      { path: `${MS_GALLERY}\\editor_03_3d_viewport_expanded.png`, caption: '3D Viewport Expanded' },
      { path: `${MS_GALLERY}\\editor_02_maximized_view.png`, caption: 'Maximized Studio View' },
      { path: `${MS_GALLERY}\\editor_04_floating_window.png`, caption: 'Undocked Floating Window' },
    ],
  },
  {
    id: 'material-lab',
    name: 'MaterialLab (FortMaterial)',
    category: 'engine',
    subcategory: 'Rendering & Shaders',
    branch: 'Godot-Refactoring-MaterialLab',
    description: '73종 셰이더/머티리얼 PoC 랩 및 인터랙티브 갤러리 (Skin SSS, Hair Aniso, Eye, Toon, Hologram).',
    projectPath: `${MATERIAL_LAB_WORKTREE}\\playforge\\material_lab`,
    defaultEngineId: 'godot-4.7.2',
    defaultModeId: 'gallery',
    tags: ['Godot 4.7.2', 'Shaders', 'Material', 'PBR/Toon'],
    modes: [
      { id: 'gallery', label: 'Material Gallery (73종)', desc: 'res://demo/gallery.tscn 인터랙티브 갤러리 실행', scene: 'res://demo/gallery.tscn', engineArgs: [], userArgs: [] },
      { id: 'poc-0', label: 'PoC Lab · Stage 0', desc: 'material_lab_poc.tscn 기본 스테이지', scene: 'res://demo/material_lab_poc.tscn', engineArgs: [], userArgs: ['--stage=0'] },
      { id: 'poc-1', label: 'PoC Lab · Stage 1', desc: 'material_lab_poc.tscn Stage 1', scene: 'res://demo/material_lab_poc.tscn', engineArgs: [], userArgs: ['--stage=1'] },
      { id: 'editor', label: 'Godot Editor', desc: 'MaterialLab 프로젝트 에디터 열기', engineArgs: ['--editor'], userArgs: [] },
    ],
    argHints: [
      { flag: '--stage=0', target: 'user', desc: 'PoC 랩 초기 스테이지 번호 (0~N)' },
      { flag: '--material=skin_sss', target: 'user', desc: '갤러리 초기 선택 머티리얼 ID' },
    ],
    screenshots: [
      { path: `${MAT_SHOTS}\\poc_05_eye.png`, caption: 'Eye Refraction Shader' },
      { path: `${MAT_SHOTS}\\poc_06_hair_aniso.png`, caption: 'Anisotropic Hair Shader' },
      { path: `${MAT_SHOTS}\\poc_07_skin_sss.png`, caption: 'Skin Subsurface Scattering' },
      { path: `${MAT_SHOTS}\\poc_08_derez_holo.png`, caption: 'Derez Hologram Shader' },
      { path: `${MAT_SHOTS}\\poc_02_anime_shading.png`, caption: 'Anime Shading' },
      { path: `${MAT_SHOTS}\\poc_04_vrm_mtoon.png`, caption: 'VRM MToon Shader' },
    ],
  },
  {
    id: 'yebis-optical',
    name: 'YEBIS Post-FX Optical Lab',
    category: 'engine',
    subcategory: 'Rendering & Shaders',
    branch: 'Godot-Refactoring-YEBIS',
    description: '시네마틱 포스트 프로세싱 옵티컬 랩 (Glare, Bokeh DoF, Motion Blur, Tonemap, Forward+/Mobile/Compat 비교).',
    projectPath: `${WORKTREES_ROOT}\\Godot-Refactoring-YEBIS\\playforge\\yebis`,
    defaultEngineId: 'godot-4.7.2',
    defaultModeId: 'optical-fp',
    tags: ['Godot 4.7.2', 'PostFX', 'Bokeh', 'Glare'],
    modes: [
      { id: 'optical-fp', label: 'Optical Lab (Forward+)', desc: 'yebis_optical_lab.tscn (Vulkan Forward+)', scene: 'res://demo/yebis_optical_lab.tscn', renderer: 'forward_plus', engineArgs: [], userArgs: [] },
      { id: 'optical-mobile', label: 'Optical Lab (Mobile)', desc: 'Mobile 렌더러 비교 모드', scene: 'res://demo/yebis_optical_lab.tscn', renderer: 'mobile', engineArgs: [], userArgs: [] },
      { id: 'optical-compat', label: 'Optical Lab (Compatibility)', desc: 'OpenGL Compatibility 렌더러 비교', scene: 'res://demo/yebis_optical_lab.tscn', renderer: 'gl_compatibility', engineArgs: [], userArgs: [] },
      { id: 'editor', label: 'Godot Editor', desc: 'YEBIS 프로젝트 에디터 열기', engineArgs: ['--editor'], userArgs: [] },
    ],
    argHints: [],
    screenshots: [
      { path: `${YEBIS_SHOTS}\\01_cinematic_on.png`, caption: 'Cinematic Post-FX ON' },
      { path: `${YEBIS_SHOTS}\\02_glare_on.png`, caption: 'Optical Glare ON' },
      { path: `${YEBIS_SHOTS}\\03_bokeh_on.png`, caption: 'Bokeh Depth of Field' },
      { path: `${YEBIS_SHOTS}\\04_motion_on.png`, caption: 'Motion Blur ON' },
      { path: `${YEBIS_SHOTS}\\07_compat_on.png`, caption: 'Compatibility Mode ON' },
    ],
  },
  {
    id: 'npr-lab',
    name: 'NPR Stylized Shaders Lab',
    category: 'engine',
    subcategory: 'Rendering & Shaders',
    branch: 'Godot-Refactoring-NPR',
    description: '셀 셰이딩·아웃라인·LUT·환경 NPR 스타일라이즈드 셰이더 랩.',
    projectPath: `${WORKTREES_ROOT}\\Godot-Refactoring-NPR\\playforge\\yebis`,
    defaultEngineId: 'godot-4.7.2',
    defaultModeId: 'stage-1',
    tags: ['Godot 4.7.2', 'NPR', 'Toon', 'LUT'],
    modes: [
      { id: 'stage-1', label: 'NPR Lab · Stage 1', desc: 'demo/npr/lab.tscn 기본 스테이지', scene: 'res://demo/npr/lab.tscn', engineArgs: [], userArgs: ['--stage=1'] },
      { id: 'stage-7', label: 'NPR Lab · Stage 7', desc: 'NPR Stage 7 프리셋', scene: 'res://demo/npr/lab.tscn', engineArgs: [], userArgs: ['--stage=7'] },
      { id: 'stage-9', label: 'NPR Lab · Stage 9 (LUT)', desc: 'NPR Stage 9 LUT 비교', scene: 'res://demo/npr/lab.tscn', engineArgs: [], userArgs: ['--stage=9'] },
      { id: 'editor', label: 'Godot Editor', desc: 'NPR 프로젝트 에디터 열기', engineArgs: ['--editor'], userArgs: [] },
    ],
    argHints: [
      { flag: '--stage=1', target: 'user', desc: 'NPR 랩 스테이지 인덱스 (1~9)' },
    ],
    screenshots: [
      { path: `${NPR_SHOTS}\\local_lut.png`, caption: 'NPR LUT Grading' },
      { path: `${NPR_SHOTS}\\grid.png`, caption: 'NPR Shader Comparison Grid' },
      { path: `${NPR_SHOTS}\\forest_before.png`, caption: 'NPR Forest Environment' },
      { path: `${NPR_SHOTS}\\local_8_0.png`, caption: 'NPR Stage 8' },
    ],
  },
  {
    id: 'physics-test',
    name: 'PhysicsTest (Forge / Havok / Stock)',
    category: 'engine',
    subcategory: 'Physics & Simulation',
    branch: 'Godot-Refactoring-Physics',
    description: 'Jolt-Forge v7-50 vs Havok vs Stock Jolt 25-TC 물리 벤치마크 & 인터랙티브 데모.',
    projectPath: `${GODOT_PROJECTS_ROOT}\\Godot-PhysicsTest`,
    defaultEngineId: 'godot-forge-physics',
    defaultModeId: 'interactive',
    tags: ['Physics', 'Jolt-Forge', 'Havok', 'Benchmark'],
    modes: [
      { id: 'interactive', label: 'Interactive Viewer (Forge)', desc: 'Jolt-Forge 엔진으로 인터랙티브 물리 씬 탐색', engineId: 'godot-forge-physics', engineArgs: [], userArgs: [] },
      { id: 'interactive-havok', label: 'Interactive Viewer (Havok)', desc: 'Havok 물리 백엔드로 실행', engineId: 'godot-havok-physics', engineArgs: [], userArgs: [] },
      { id: 'interactive-stock', label: 'Interactive Viewer (Stock)', desc: 'Stock Jolt 물리 백엔드로 실행', engineId: 'godot-stock-physics', engineArgs: [], userArgs: [] },
      { id: 'bench10', label: 'Bench 10 Suite (--bench --quit)', desc: '표준 10개 벤치마크 자동 실행 후 종료', engineId: 'godot-forge-physics', engineArgs: [], userArgs: ['--bench', '--quit', '--tag=forge'] },
      { id: 'all-shots', label: 'All Demos + Capture (--demos=all --shots)', desc: '전체 물리 데모 순회 및 스샷 저장', engineId: 'godot-forge-physics', engineArgs: [], userArgs: ['--bench', '--demos=all', '--shots', '--quit'] },
      { id: 'stability', label: 'Stability Check (--stability)', desc: '스태킹·드리프트 안정성 검증 모드', engineId: 'godot-forge-physics', engineArgs: [], userArgs: ['--stability', '--quit'] },
      { id: 'editor', label: 'Godot 4.7.2 Editor', desc: 'Godot-PhysicsTest 에디터로 열기', engineId: 'godot-4.7.2', engineArgs: ['--editor'], userArgs: [] },
    ],
    argHints: [
      { flag: '--bench', target: 'user', desc: '자동 벤치마크 모드 활성화' },
      { flag: '--quit', target: 'user', desc: '완료 후 자동 종료' },
      { flag: '--shots', target: 'user', desc: '각 데모 스크린샷 자동 저장' },
      { flag: '--demos=all', target: 'user', desc: '전체 데모 또는 CSV ID (예: --demos=1,2,24)' },
      { flag: '--threads=8', target: 'user', desc: '물리 워커 스레드 수 지정' },
      { flag: '--ticks=300', target: 'user', desc: '시뮬레이션 틱 수 오버라이드' },
      { flag: '--tag=forge', target: 'user', desc: '벤치마크 결과 태그명' },
    ],
    screenshots: [
      { path: `${PHYS_SHOTS}\\godot_demo_71.png`, caption: 'Physics Demo #71' },
      { path: `${PHYS_SHOTS}\\godot_demo_24.png`, caption: 'Physics Demo #24 Pyramid' },
      { path: `${PHYS_SHOTS}\\godot_demo_34.png`, caption: 'Physics Demo #34' },
      { path: `${PHYS_SHOTS}\\godot_demo_42.png`, caption: 'Physics Demo #42' },
    ],
  },
  {
    id: 'havok-profile',
    name: 'Havok Physics Profile',
    category: 'engine',
    subcategory: 'Physics & Simulation',
    branch: 'Godot-Refactoring-Physics',
    description: '대규모 리지드바디/폭발/충돌 프로파일링 씬 (Jolt vs Havok).',
    projectPath: `${WORKTREES_ROOT}\\Godot-Refactoring-Physics\\playforge\\physics\\havok_profile\\godot`,
    defaultEngineId: 'godot-4.7.2',
    defaultModeId: 'play',
    tags: ['Physics', 'Havok', 'Profile'],
    modes: [
      { id: 'play', label: 'Play Profile Scene', desc: 'main.tscn 실행', engineArgs: [], userArgs: [] },
      { id: 'play-havok', label: 'Play with GodotHavok', desc: 'GodotHavok 바이너리로 실행', engineId: 'godot-havok-physics', engineArgs: [], userArgs: [] },
      { id: 'editor', label: 'Godot Editor', desc: '에디터에서 열기', engineArgs: ['--editor'], userArgs: [] },
    ],
    argHints: [],
    screenshots: [
      { path: `${HAVOK_SHOTS}\\shot-jolt-size96-t220.png`, caption: 'Jolt Size 96 (t=220)' },
      { path: `${HAVOK_SHOTS}\\shot-jolt-size48-t220.png`, caption: 'Jolt Size 48 (t=220)' },
      { path: `${HAVOK_SHOTS}\\shot-jolt-size96-t055.png`, caption: 'Jolt Size 96 (t=55)' },
    ],
  },
  {
    id: 'cloth-studio',
    name: 'Cloth Studio (v0.3.0)',
    category: 'engine',
    subcategory: 'Physics & Simulation',
    branch: 'Godot-Refactoring-Cloth',
    description: '통합 StaticMesh·SkeletalMesh Cloth 시뮬레이션 및 멀티섹션 DeformedSurface 랩.',
    projectPath: `${WORKTREES_ROOT}\\Godot-Refactoring-Cloth\\playforge\\cloth`,
    defaultEngineId: 'godot-4.7.2',
    defaultModeId: 'unified',
    tags: ['Godot 4.7.2', 'Cloth', 'XPBD', '3D'],
    modes: [
      { id: 'unified', label: 'Unified Cloth Lab', desc: 'demo/unified_cloth_lab.tscn (통합 천 시뮬레이션)', scene: 'res://demo/unified_cloth_lab.tscn', engineArgs: [], userArgs: [] },
      { id: 'mesh', label: 'Mesh Cloth Lab', desc: 'demo/mesh_cloth_lab.tscn', scene: 'res://demo/mesh_cloth_lab.tscn', engineArgs: [], userArgs: [] },
      { id: 'basic', label: 'Cloth Lab (Basic)', desc: 'demo/cloth_lab.tscn', scene: 'res://demo/cloth_lab.tscn', engineArgs: [], userArgs: [] },
      { id: 'editor', label: 'Godot Editor', desc: 'Cloth Studio 에디터 열기', engineArgs: ['--editor'], userArgs: [] },
    ],
    argHints: [],
    screenshots: [
      { path: `${CLOTH_SHOTS}\\unified_cloth_lab.png`, caption: 'Unified Cloth Lab' },
      { path: `${CLOTH_SHOTS}\\mesh_cloth_lab_ab.png`, caption: 'Mesh Cloth Lab A/B' },
      { path: `${CLOTH_SHOTS}\\cloth_lab_ab.png`, caption: 'Cloth Lab A/B' },
    ],
  },
  {
    id: 'animation-studio',
    name: 'Animation Studio (HKB VM)',
    category: 'engine',
    subcategory: 'Animation',
    branch: 'Godot-Refactoring-AnimationStudio',
    description: '통합 HKB 그래프 VM, 28캐릭터 로스터, 4족 Locomotor, Hero AI·파쿠르, Soldier 114본 비교 데모.',
    projectPath: `${WORKTREES_ROOT}\\Godot-Refactoring-AnimationStudio\\playforge\\animation_studio`,
    defaultEngineId: 'godot-4.7.2',
    defaultModeId: 'lab',
    tags: ['Animation', 'HKB', 'Locomotion', '3D'],
    modes: [
      { id: 'lab', label: 'Animation Lab (메인 런처)', desc: 'res://demo/animation_lab.tscn', scene: 'res://demo/animation_lab.tscn', engineArgs: [], userArgs: [] },
      { id: 'ai-hero', label: 'Hero AI Pathfinding Demo', desc: 'res://hero/ai/hero_ai_demo.tscn', scene: 'res://hero/ai/hero_ai_demo.tscn', engineArgs: [], userArgs: [] },
      { id: 'arena', label: 'Hero Parkour Arena', desc: 'res://hero/arena/hero_arena.tscn', scene: 'res://hero/arena/hero_arena.tscn', engineArgs: [], userArgs: [] },
      { id: 'world', label: '4-Character Arena World', desc: 'res://hero/arena/hero_arena_world.tscn', scene: 'res://hero/arena/hero_arena_world.tscn', engineArgs: [], userArgs: [] },
      { id: 'roster', label: '28 Character Showcase', desc: 'res://characters/character_showcase.tscn', scene: 'res://characters/character_showcase.tscn', engineArgs: [], userArgs: [] },
      { id: 'quadruped', label: 'Quadruped Locomotor Studio', desc: 'res://quadruped/quadruped_locomotor_studio.tscn', scene: 'res://quadruped/quadruped_locomotor_studio.tscn', engineArgs: [], userArgs: [] },
      { id: 'soldier', label: 'Soldier 114-Bone Demo', desc: 'res://soldier/soldier_demo.tscn', scene: 'res://soldier/soldier_demo.tscn', engineArgs: [], userArgs: [] },
      { id: 'editor', label: 'Godot Editor', desc: 'Animation Studio 에디터 열기', engineArgs: ['--editor'], userArgs: [] },
    ],
    argHints: [],
    screenshots: [
      { path: `${ANIM_SHOTS}\\02_hero_full_96clips_dockblur.png`, caption: 'Hero 96 Clips Showcase' },
      { path: `${ANIM_SHOTS}\\03_soldier_full_139clips_subwayblur.png`, caption: 'Soldier 139 Clips Showcase' },
      { path: `${ANIM_SHOTS}\\04_dismemberment_np_ragdoll_roomblur.png`, caption: 'Ragdoll Physics Demo' },
    ],
  },

  // ========================
  // Forge-GameDev-* 게임 데모
  // ========================
  {
    id: 'gamedev-rim',
    name: '변방의 기록 (RimWorld 복원)',
    category: 'gamedev',
    subcategory: 'Colony & Sim',
    branch: 'Forge-GameDev-Rim',
    description: 'FrontierColonyGodot — 10-GenStep 원작 맵 생성기, GPU 셰이더·VFX·무균 병원·습격 시뮬레이션.',
    projectPath: `${GODOT_PROJECTS_ROOT}\\FrontierColonyGodot`,
    defaultEngineId: 'godot-4.7.2',
    defaultModeId: 'rworld-fresh',
    tags: ['Forge-GameDev', 'Colony', 'RimWorld', '2D'],
    modes: [
      { id: 'rworld-fresh', label: 'RWorld 모드 (새 게임)', desc: '--rworld --fresh 옵션으로 신규 맵 생성 시작', engineArgs: [], userArgs: ['--rworld', '--fresh'] },
      { id: 'rworld', label: 'RWorld 모드 (이어하기)', desc: '--rworld 옵션으로 세이브 이어하기', engineArgs: [], userArgs: ['--rworld'] },
      { id: 'play-continue', label: '기본 모드 (이어하기)', desc: '기본 콜로니 보드 이어하기', engineArgs: [], userArgs: [] },
      { id: 'play-fresh', label: '기본 모드 (새 게임)', desc: '--fresh 옵션으로 초기화 시작', engineArgs: [], userArgs: ['--fresh'] },
      { id: 'editor', label: 'Godot Editor', desc: 'FrontierColonyGodot 에디터 열기', engineArgs: ['--editor'], userArgs: [] },
    ],
    argHints: [
      { flag: '--rworld', target: 'user', desc: 'RWorld 확장 시뮬레이션·맵생성기 활성화' },
      { flag: '--fresh', target: 'user', desc: '기존 세이브 무시하고 새 정착지 시작' },
    ],
    screenshots: [
      { path: `${RIM_SHOTS}\\67_rea_mapgen_boreal_marsh_pines_and_river.png`, caption: 'Boreal Marsh & River MapGen' },
      { path: `${RIM_SHOTS}\\66_rea_mapgen_desert_canyon_cactus_and_ruins.png`, caption: 'Desert Canyon & Ruins' },
      { path: `${RIM_SHOTS}\\68_rea_mapgen_elevation_fertility_noise_overlay.png`, caption: 'Elevation & Fertility Noise Overlay' },
    ],
  },
  {
    id: 'gamedev-cosmoteer',
    name: 'Cosmoteer · 함선 실험실',
    category: 'gamedev',
    subcategory: 'Space & Tactics',
    branch: 'Forge-GameDev-Cosmoteer',
    description: '모듈러 우주선 건조·이온 빔·열 관리·함대전 시뮬레이션 (Godot 4.7.2).',
    projectPath: `${WORKTREES_ROOT}\\Forge-GameDev-Cosmoteer\\forge\\Templates\\cosmoteer`,
    defaultEngineId: 'godot-4.7.2',
    defaultModeId: 'play',
    tags: ['Forge-GameDev', 'Space', 'Shipbuilder'],
    modes: [
      { id: 'play', label: 'Play 함선 실험실', desc: 'scenes/main.tscn 실행', engineArgs: [], userArgs: [] },
      { id: 'editor', label: 'Godot Editor', desc: 'Cosmoteer 프로젝트 에디터 열기', engineArgs: ['--editor'], userArgs: [] },
    ],
    argHints: [],
    screenshots: [
      { path: `${GODOT_PROJECTS_ROOT}\\games\\cosmoteer\\Archive\\Source\\v3.0.0\\source\\docs\\screenshots\\starforge_battle.jpg`, caption: 'Cosmoteer Ship Battle' },
      { path: `${GODOT_PROJECTS_ROOT}\\games\\cosmoteer\\Archive\\Source\\v3.0.0\\source\\docs\\screenshots\\starforge_v2_tactical.jpg`, caption: 'Tactical Ship View' },
    ],
  },
  {
    id: 'gamedev-dst',
    name: "Don't Starve Together (Godot 복원)",
    category: 'gamedev',
    subcategory: 'Survival',
    branch: 'Forge-GameDev-DontStarveTogether',
    description: '컬러 큐브 조명·바이옴 타일·생존 제작 시스템 Godot 4.7 복원판.',
    projectPath: `${WORKTREES_ROOT}\\Forge-GameDev-DontStarveTogether\\forge\\Templates\\dont-starve-together`,
    defaultEngineId: 'godot-4.7.2',
    defaultModeId: 'play',
    tags: ['Forge-GameDev', 'Survival', '2.5D'],
    modes: [
      { id: 'play', label: 'Play DST', desc: 'scenes/main.tscn 실행', engineArgs: [], userArgs: [] },
      { id: 'editor', label: 'Godot Editor', desc: 'DST 프로젝트 에디터 열기', engineArgs: ['--editor'], userArgs: [] },
    ],
    argHints: [],
    screenshots: [
      { path: `${GODOT_PROJECTS_ROOT}\\games\\dont-starve\\Web\\assets\\gameplay-intro.png`, caption: 'DST Survival World' },
    ],
  },
  {
    id: 'gamedev-ftl',
    name: 'FTL: Faster Than Light (Godot 복원)',
    category: 'gamedev',
    subcategory: 'Space & Tactics',
    branch: 'Forge-GameDev-FTL',
    description: '함선 전력 분배·승무원 이동·실시간 일시정지 우주 전투 복원판.',
    projectPath: `${WORKTREES_ROOT}\\Forge-GameDev-FTL\\forge\\Templates\\ftl`,
    defaultEngineId: 'godot-4.7.2',
    defaultModeId: 'play-hd',
    tags: ['Forge-GameDev', 'Roguelike', 'Space'],
    modes: [
      { id: 'play-hd', label: 'Play (1280x720 Windowed)', desc: '표준 창 모드 실행', windowMode: 'windowed', resolution: '1280x720', engineArgs: [], userArgs: [] },
      { id: 'play-fhd', label: 'Play (1920x1080)', desc: 'FHD 해상도 실행', windowMode: 'windowed', resolution: '1920x1080', engineArgs: [], userArgs: [] },
      { id: 'editor', label: 'Godot Editor', desc: 'FTL 프로젝트 에디터 열기', engineArgs: ['--editor'], userArgs: [] },
    ],
    argHints: [],
    screenshots: [
      { path: `${GODOT_PROJECTS_ROOT}\\games\\ftl\\Source\\Project\\STARWARD_Source\\docs\\STARWARD_v3_Gameplay.jpg`, caption: 'FTL Tactical Combat' },
      { path: `${GODOT_PROJECTS_ROOT}\\games\\ftl\\Source\\Project\\STARWARD_Source\\docs\\STARWARD_v3_Hangar.jpg`, caption: 'Ship Hangar' },
    ],
  },
  {
    id: 'gamedev-oni',
    name: '숨 · Oxygen Not Included',
    category: 'gamedev',
    subcategory: 'Colony & Sim',
    branch: 'Forge-GameDev-ONI',
    description: '기체/액체 열역학·간헐천 분출·지하 기지 시뮬레이션 (breath-sim 워크트리).',
    projectPath: `${WORKTREES_ROOT}\\breath-sim\\forge\\Templates\\oxygen-not-included`,
    defaultEngineId: 'godot-4.7.2',
    defaultModeId: 'play',
    tags: ['Forge-GameDev', 'Colony', 'Thermodynamics'],
    modes: [
      { id: 'play', label: 'Play ONI', desc: 'scenes/main.tscn 실행', engineArgs: [], userArgs: [] },
      { id: 'editor', label: 'Godot Editor', desc: 'ONI 프로젝트 에디터 열기', engineArgs: ['--editor'], userArgs: [] },
    ],
    argHints: [],
    screenshots: [
      { path: `${GODOT_PROJECTS_ROOT}\\games\\oxygen-not-included\\Source\\Project\\docs\\screenshots\\v3-desktop.jpg`, caption: 'ONI Colony Base' },
      { path: `${GODOT_PROJECTS_ROOT}\\games\\oxygen-not-included\\Source\\Project\\docs\\screenshots\\v3-landscape.jpg`, caption: 'ONI Landscape' },
    ],
  },
  {
    id: 'gamedev-rallyon',
    name: '랠리온 | Rally On (GameDev)',
    category: 'gamedev',
    subcategory: 'Sports & Action',
    branch: 'Forge-GameDev-RallyOn',
    description: 'BallSimulator 커스텀 물리·스핀·바운드 3D 테니스 게임 프로젝트.',
    projectPath: `${WORKTREES_ROOT}\\Forge-GameDev-RallyOn\\forge\\Templates\\rally-on`,
    defaultEngineId: 'godot-4.7.2',
    defaultModeId: 'play',
    tags: ['Forge-GameDev', 'Tennis', 'BallSimulator'],
    modes: [
      { id: 'play', label: 'Play Rally On', desc: 'scenes/main.tscn 실행', engineArgs: [], userArgs: [] },
      { id: 'editor', label: 'Godot Editor', desc: 'Rally On 에디터 열기', engineArgs: ['--editor'], userArgs: [] },
    ],
    argHints: [],
    screenshots: [
      { path: `${MS_TENNIS}\\1v1_Forward.png`, caption: 'Rally On Court Action' },
      { path: `${MS_TENNIS}\\1v1_Slice.png`, caption: 'Slice Shot' },
    ],
  },
  {
    id: 'gamedev-rai',
    name: 'Scrap to Starship (Rai / Captain Forever)',
    category: 'gamedev',
    subcategory: 'Space & Tactics',
    branch: 'Forge-GameDev-Rai-space',
    description: '우주 잔해 조립·함선 개조·지하 콜로니 모드 하이브리드 프로젝트.',
    projectPath: `${WORKTREES_ROOT}\\Forge-GameDev-Rai-space\\forge\\Templates\\captain-forever`,
    defaultEngineId: 'godot-4.7.2',
    defaultModeId: 'play',
    tags: ['Forge-GameDev', 'Space', 'Builder'],
    modes: [
      { id: 'play', label: 'Play Starship', desc: 'scenes/main.tscn 플레이 모드', engineArgs: [], userArgs: [] },
      { id: 'edit-mode', label: 'Ship Edit Mode (--edit-mode)', desc: '함선 파츠 편집 모드로 바로 진입', engineArgs: [], userArgs: ['--edit-mode'] },
      { id: 'editor', label: 'Godot Editor', desc: 'Rai 프로젝트 에디터 열기', engineArgs: ['--editor'], userArgs: [] },
    ],
    argHints: [
      { flag: '--edit-mode', target: 'user', desc: '함선 빌더 편집 모드로 시작' },
    ],
    screenshots: [
      { path: `${GODOT_PROJECTS_ROOT}\\artifacts\\rai-part-sounds\\site\\evidence\\02_cards_playing.png`, caption: 'Rai Parts Showcase' },
      { path: `${GODOT_PROJECTS_ROOT}\\artifacts\\rai-part-sounds\\site\\evidence\\01_matrix_desktop.png`, caption: 'Parts Matrix' },
    ],
  },
];

export function resolveEngines() {
  return ENGINE_BINARIES.map((e) => {
    const guiExists = fs.existsSync(e.guiPath);
    const consoleExists = fs.existsSync(e.consolePath);
    return {
      ...e,
      guiExists,
      consoleExists,
      available: guiExists || consoleExists,
    };
  });
}

export function resolveEngineExe(engineId, useConsole = false) {
  const engines = resolveEngines();
  const found = engines.find((e) => e.id === engineId) || engines.find((e) => e.available) || engines[0];
  if (useConsole && found.consoleExists) return found.consolePath;
  if (!useConsole && found.guiExists) return found.guiPath;
  return found.consoleExists ? found.consolePath : found.guiPath;
}

export function listCapturesForDemo(capturesDir, demoId) {
  if (!fs.existsSync(capturesDir)) return [];
  const prefix = `${demoId}__`;
  try {
    return fs
      .readdirSync(capturesDir)
      .filter((f) => f.startsWith(prefix) && /\.(png|jpg|jpeg|webp)$/i.test(f))
      .map((f) => {
        const full = path.join(capturesDir, f);
        const stat = fs.statSync(full);
        return {
          path: full,
          caption: `Live Capture (${new Date(stat.mtimeMs).toLocaleString('ko-KR')})`,
          captured: true,
          mtimeMs: stat.mtimeMs,
        };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
  } catch {
    return [];
  }
}

export function resolveDemoScreenshots(demo, capturesDir) {
  const captured = listCapturesForDemo(capturesDir, demo.id);
  const curated = (demo.screenshots || []).filter((s) => fs.existsSync(s.path));
  return [...captured, ...curated];
}

export function resolveCatalog(capturesDir) {
  const engines = resolveEngines();
  const engineMap = new Map(engines.map((e) => [e.id, e]));
  const demos = DEMO_CATALOG.map((demo) => {
    const projectGodot = path.join(demo.projectPath, 'project.godot');
    const projectExists = fs.existsSync(projectGodot);
    const eng = engineMap.get(demo.defaultEngineId) || engines[0];
    const shots = resolveDemoScreenshots(demo, capturesDir);
    return {
      ...demo,
      projectExists,
      engineAvailable: Boolean(eng?.available),
      screenshots: shots.map((s, idx) => ({
        idx,
        caption: s.caption,
        captured: Boolean(s.captured),
        url: `/api/image?id=${encodeURIComponent(demo.id)}&idx=${idx}&t=${s.mtimeMs || 1}`,
        filePath: s.path,
      })),
    };
  });
  return { engines, demos };
}

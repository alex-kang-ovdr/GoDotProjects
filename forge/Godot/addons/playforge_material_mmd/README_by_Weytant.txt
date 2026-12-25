HM Hair Shader for Unreal Engine 5
Made by Weytant
X: https://x.com/Weytant_V

If you share it, please keep this file with it.
配布や共有をするときは、このファイルも一緒に入れてください。
공유할 때는 이 파일도 함께 넣어 주세요.

For UE 5.6 or newer.

EN / 日本語 / 한국어


==================================================
ENGLISH
==================================================

Works with any HM map, painted by hand or made with Anime Hair HM Toolkit.

INSTALL
1. Close Unreal Engine.
2. Copy the HM_Hair folder straight into the Content folder of your project.
   It has to be: YourProject/Content/HM_Hair
   Do not rename it and do not put it inside another folder.
3. Open the project. The material is HM_Hair/M_HM_Hair.

TEXTURES
Open each texture and check these settings:

  HM map        sRGB OFF    Compression: BC7
  Hair color    sRGB ON     Compression: BC7 or Default

Save the hair color as an 8-bit PNG. Unreal turns sRGB off for 16-bit PNG files and the color gets pale.
If that happens, just turn sRGB on.

MATERIAL
1. Duplicate MI_HM_Hair. It is an instance with my own settings, a good place to start.
   For the default settings: right-click M_HM_Hair > Create Material Instance.
2. In the instance, turn on "HM Map" and "Hair Color" and put your textures there.
3. Put the instance on the hair.
If the hair has several materials (bangs, back hair...), make one instance for each.
There is no need to copy M_HM_Hair itself.

LIGHT
The shader follows the Directional Light of the level. "Atmosphere Sun Light" must be on.
To set the direction yourself: Use Manual Light = 1, then change Manual Light Direction.

MAIN SLIDERS
  Shadow Tint             color of the shadow
  Shadow Amount           0 = no shadow, only the texture
  Shadow Bias             more = more shadow
  Shadow Softness         0 = hard edge
  Darken Strength         dark strands go into shadow sooner
  Lighten Strength        light strands stay lit longer
  Map Strength            how much the HM map moves the shadow
  Neutral Gray            the green value of the HM map that moves nothing
  Highlight Color         color of the highlights and the hair ring
  Highlight Intensity     brightness
  Highlight Size          more = the ring shows from more angles
  Highlight Softness      0 = appears at once, more = fades in softly
  Grow With Light         1 = the ring grows and shrinks with the light
  Highlight Shift         how far the highlights slide, 0 = off. Try 0.003 to 0.02
  Shift From Light        0 = they slide with the camera, 1 = with the light

GOOD TO KNOW
- Keep the normals from your FBX when you import it (Recompute Normals off).
- The shader is Unlit: other objects do not cast shadows on the hair.
- The hair keeps the same brightness in every scene, at night too.
- Thin light dots on the strand edges from far away: open the HM map and try
  Mip Gen Settings > NoMipmaps.


==================================================
日本語
==================================================

HMマップならどれでも使えます。手描きでも、Anime Hair HM Toolkitで作ったものでもOKです。
UE 5.6以降が必要です。

導入
1. Unreal Engineを閉じます。
2. HM_Hairフォルダを、プロジェクトのContentフォルダの直下にコピーします。
   例: YourProject/Content/HM_Hair
   フォルダ名の変更や、別のフォルダの中に入れるのは避けてください。
3. プロジェクトを開きます。マテリアルは HM_Hair/M_HM_Hair です。

テクスチャ
それぞれのテクスチャを開いて、設定を確認してください。

  HMマップ     sRGB オフ    圧縮: BC7
  髪の色       sRGB オン    圧縮: BC7 または Default

髪の色は8bitのPNGで保存してください。16bitのPNGはUE側でsRGBがオフになり、色が薄くなります。
その場合はsRGBをオンにすれば直ります。

マテリアル
1. MI_HM_Hairを複製します。自分が使っている設定が入ったインスタンスなので、ここから始めるのが楽です。
   初期設定から始めたい場合は、M_HM_Hairを右クリック > マテリアルインスタンスを作成。
2. インスタンスで「HM Map」と「Hair Color」にチェックを入れ、テクスチャを設定します。
3. インスタンスを髪に割り当てます。
前髪と後ろ髪などでマテリアルが分かれている場合は、それぞれにインスタンスを1つずつ作ってください。
M_HM_Hair自体を複製する必要はありません。

ライト
レベルのDirectional Lightに追従します。「Atmosphere Sun Light」をオンにしてください。
向きを自分で決めたい場合は、Use Manual Lightを1にしてManual Light Directionを調整します。

主なパラメータ
  Shadow Tint             影の色
  Shadow Amount           0で影なし（テクスチャのみ）
  Shadow Bias             上げるほど影が増える
  Shadow Softness         0でくっきりした境界
  Darken Strength         暗い毛束が早めに影に入る
  Lighten Strength        明るい毛束が影に入りにくくなる
  Map Strength            HMマップが影に与える強さ
  Neutral Gray            影を動かさない緑チャンネルの値
  Highlight Color         ハイライトと天使の輪の色
  Highlight Intensity     明るさ
  Highlight Size          上げるほど広い角度で輪が見える
  Highlight Softness      0でパッと出る、上げるとふわっと出る
  Grow With Light         1で光に合わせて輪が伸び縮みする
  Highlight Shift         ハイライトがずれる量。0でオフ、0.003〜0.02くらいがおすすめ
  Shift From Light        0でカメラ、1でライトに合わせてずれる

補足
- FBXのインポート時は、元の法線をそのまま使ってください（Recompute Normalsはオフ）。
- Unlitのシェーダーなので、他のオブジェクトの影は髪に落ちません。
- どのシーンでも（夜でも）髪の明るさは変わりません。
- 遠くから見たときに毛束の縁に細かい光の点が出る場合は、HMマップの
  Mip Gen SettingsをNoMipmapsにしてみてください。


==================================================
한국어
==================================================

어떤 HM 맵이든 사용할 수 있습니다. 직접 그린 맵도, Anime Hair HM Toolkit으로 만든 맵도 됩니다.
UE 5.6 이상이 필요합니다.

설치
1. Unreal Engine을 닫습니다.
2. HM_Hair 폴더를 프로젝트의 Content 폴더 바로 아래에 복사합니다.
   예: YourProject/Content/HM_Hair
   폴더 이름을 바꾸거나 다른 폴더 안에 넣지 마세요.
3. 프로젝트를 엽니다. 머티리얼은 HM_Hair/M_HM_Hair 입니다.

텍스처
텍스처를 하나씩 열어 설정을 확인하세요.

  HM 맵        sRGB 끄기    압축: BC7
  머리 색      sRGB 켜기    압축: BC7 또는 Default

머리 색은 8비트 PNG로 저장하세요. 16비트 PNG는 언리얼에서 sRGB가 꺼져 색이 옅어집니다.
그럴 때는 sRGB를 켜면 됩니다.

머티리얼
1. MI_HM_Hair를 복제합니다. 제가 쓰는 설정이 들어 있는 인스턴스라 여기서 시작하면 편합니다.
   기본 설정에서 시작하려면 M_HM_Hair를 우클릭 > 머티리얼 인스턴스 생성.
2. 인스턴스에서 "HM Map"과 "Hair Color"를 체크하고 텍스처를 넣습니다.
3. 인스턴스를 머리카락에 적용합니다.
앞머리와 뒷머리처럼 머티리얼이 나뉘어 있으면 각각 인스턴스를 하나씩 만드세요.
M_HM_Hair 자체를 복사할 필요는 없습니다.

라이트
레벨의 Directional Light를 따라갑니다. "Atmosphere Sun Light"를 켜 두세요.
방향을 직접 정하려면 Use Manual Light를 1로 하고 Manual Light Direction을 조절하세요.

주요 파라미터
  Shadow Tint             그림자 색
  Shadow Amount           0 = 그림자 없음 (텍스처만)
  Shadow Bias             높일수록 그림자가 많아짐
  Shadow Softness         0 = 선명한 경계
  Darken Strength         어두운 가닥이 더 빨리 그림자에 들어감
  Lighten Strength        밝은 가닥이 더 오래 밝게 남음
  Map Strength            HM 맵이 그림자에 주는 영향
  Neutral Gray            그림자를 움직이지 않는 초록 채널 값
  Highlight Color         하이라이트와 헤어 링의 색
  Highlight Intensity     밝기
  Highlight Size          높일수록 더 넓은 각도에서 링이 보임
  Highlight Softness      0 = 바로 나타남, 높이면 부드럽게 나타남
  Grow With Light         1 = 빛에 따라 링이 늘어나고 줄어듦
  Highlight Shift         하이라이트가 밀리는 정도. 0 = 끔, 0.003~0.02 추천
  Shift From Light        0 = 카메라, 1 = 라이트를 따라 밀림

참고
- FBX를 가져올 때 원래 노멀을 그대로 사용하세요 (Recompute Normals 끄기).
- Unlit 셰이더라서 다른 오브젝트의 그림자는 머리카락에 생기지 않습니다.
- 어떤 장면에서도(밤에도) 머리카락 밝기가 같습니다.
- 멀리서 볼 때 가닥 가장자리에 작은 밝은 점이 보이면 HM 맵의
  Mip Gen Settings를 NoMipmaps로 바꿔 보세요.

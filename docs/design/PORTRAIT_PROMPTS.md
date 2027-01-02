# Промпти для портретів Fey Warlock

## Новий персонаж

Для генерації портретів і пробних варіантів використовуй лише Gemini API з ключем проєкту за [D109](DECISIONS.md).

Скопіюй увесь блок нижче. Заміни текст у квадратних дужках у секції `CHARACTER` власним описом або підстав один із [готових описів](#описи-персонажів) разом із його заголовком `CHARACTER`. Решту промпту залиш без змін. Для кожного персонажа генеруй окремий квадратний портрет.

Для єдиного стилю можна прикріпити [портрет Діоніса](../../assets/source/portraits/dionys.png) або [портрет Шипа](../../assets/source/portraits/shyp.png) як зразок освітлення, палітри й манери малювання. Для відмінності на полі дай новому персонажу впізнаваний силует і колірний акцент.

```text
Create a high-quality character portrait for a dark fantasy
turn-based tactical RPG called "Fey Warlock".

ART STYLE:
Hand-painted fantasy RPG portrait, classic late 1990s and
early 2000s computer RPG aesthetic, modern illustration quality.
Semi-realistic stylized anatomy, expressive facial features,
visible painterly brush strokes, rich shadows, strong silhouettes,
restrained color palette, subtle medieval fantasy atmosphere.

COMPOSITION:
Square 1:1 image, 1024x1024 pixels.
Close-up head and shoulders portrait.
Centered composition, slight three-quarter view.
The character's head occupies approximately 70% of the image.
Keep all important facial features within a central circular
safe area suitable for a round tactical game token.
The character must remain recognizable at 48x48 pixels.

LIGHTING:
Dramatic but readable directional lighting from the upper left.
Soft rim lighting separating the character from the background.
Strong contrast between the face and background.

BACKGROUND:
Simple dark desaturated blue-gray background (#151E24),
subtle painterly texture and gentle vignette.
Minimal visual distractions.

RESTRICTIONS:
No borders, no frames, no circular outlines, no text,
no typography, no interface elements, no watermarks,
no full-body composition, no elaborate scenery.
No anime, no cartoon proportions, no photorealism,
no glossy 3D render, no excessive magical effects.

CHARACTER:
[Name, species, age, occupation or role in the story.]
[Face or muzzle, eyes, hair or fur, expression and temperament.]
[Clothing, armor or natural markings visible in a close-up.]
[One distinctive silhouette feature or signature detail.]
Primary colors: [two to four colors, including one accent].

TECHNICAL SPECIFICATIONS:

Image resolution: 1024 × 1024 pixels.
Aspect ratio: 1:1 (square).
Output format: PNG.
Color space: sRGB.
Color depth: 24-bit RGB.
Background: opaque, dark textured background.
Full-bleed image covering the entire canvas.
Single character per image.

COMPOSITION AND SAFE AREA:

The portrait will be used as a character avatar in a
browser-based tactical RPG built with Phaser.

The image must work in both square and circular crops.

- Center the character horizontally.
- Position the eyes approximately 42% from the top.
- Keep the entire head, ears and important identifying
  features inside a central circular safe area with
  a diameter of 90% of the canvas width.
- Leave approximately 8–10% padding above the head.
- The head should occupy approximately 65–75%
  of the canvas height.
- Show the head, neck and upper shoulders.
- Shoulders may extend beyond the circular safe area.
- Use a frontal or slight three-quarter view.
- Keep the composition consistent across all characters.

SCALABILITY AND READABILITY:

The portrait must remain visually recognizable
when downscaled to the following resolutions:

512 × 512 — character information screen
256 × 256 — initiative screen
96 × 96 — character sidebar
48 × 48 — tactical battlefield token

Prioritize strong silhouettes, distinct facial features,
clear value separation and recognizable color accents.
Avoid excessive micro-details and visual noise.

BACKGROUND AND COLOR COMPATIBILITY:

Use a simple dark background based on #151E24.
Subtle radial gradient and painterly texture are allowed.
Ensure strong separation between the character
and the background.

The portrait must visually complement a dark fantasy
game interface using the following colors:

Dark background: #151E24
Warm ivory: #F2E8D5
Antique gold: #E1C285
Muted mint: #87D6BB
Enemy red: #FF8A79

STRICT EXCLUSIONS:

No decorative frame.
No border.
No circular mask.
No transparent corners.
No artificial rounded corners.
No text or letters.
No health bars.
No interface elements.
No directional indicators.
No grids.
No watermarks.
No character name.
No multiple portraits or contact sheets.

Deliver only the finished square portrait image.
```

## Описи персонажів

Початкові описи збережено англійською для копіювання в генератор. Для всіх п’ятьох учасників засідки доступні оригінали портретів. Звіряй із ними деталі зовнішності, зокрема пов’язку на оці Стрільця.

### Діоніс

[Картка варлока](../../content/heroes/dionys.md) · [Оригінал портрета](../../assets/source/portraits/dionys.png)

```text
CHARACTER:
Dionys, a human male Archfey Warlock, a charismatic scholar
who made a pact with the mysterious Lady of Thorns.

A man in his early thirties, slightly disheveled dark brown
hair, short trimmed beard, intelligent green eyes,
angular facial features, a subtle confident half-smile.
He looks clever, curious, dangerous and slightly mischievous.

Wearing dark elven leather armor beneath a deep purple
hooded cloak woven with living thorny vines.
A small antique gold rose-shaped clasp.
Subtle emerald magical reflections in his eyes.

His appearance suggests forbidden knowledge,
otherworldly influence and understated elegance.

Primary colors: deep violet, muted emerald green,
aged gold and dark leather brown.
```

### Шип

[Картка фейського пса](../../content/heroes/shyp.md) · [Оригінал портрета](../../assets/source/portraits/shyp.png)

```text
CHARACTER:
Shyp, a magical canine companion from the Feywild.

A medium-sized athletic dog with an expressive,
intelligent face, pointed ears, dark blue-gray fur
and lighter silver markings around the muzzle and chest.

Bright turquoise eyes with a subtle supernatural glow.
Small natural thorn-like patterns in his fur.
Alert ears, loyal expression, protective temperament.

Clearly recognizable as a dog.
No armor, no clothing, no humanoid features.
His magical origin should feel subtle and mysterious.

Primary colors: midnight blue, silver-gray,
turquoise and muted teal.
```

### Головоріз

[Картка Головоріза](../../content/enemies/thug.md) · `thug` · [Оригінал портрета](../../assets/source/portraits/thug.png)

```text
CHARACTER:
A brutal medieval harbor street thug.

A large muscular man in his late thirties,
shaved head, thick neck, broad jaw, broken nose,
heavy eyebrows and several old facial scars.

Wearing rough weathered brown leather armor,
a dirty dark red scarf and crude iron fittings.
The handle of a heavy wooden club visible behind his shoulder.

Aggressive expression, intimidating presence,
physically powerful but intellectually simple.

Primary colors: rusty red, burnt orange,
weathered brown leather and dark iron.
```

### Вбивця

[Картка Вбивці](../../content/enemies/cautious_fighter.md) · `cautious_fighter` · [Оригінал портрета](../../assets/source/portraits/cautious_fighter.png)

```text
CHARACTER:
A cunning urban assassin and professional ambusher.

A lean human male with sharp angular features,
narrow calculating eyes and a cold focused expression.

Wearing a dark charcoal hood and a burgundy cloth mask
covering the lower half of his face.
Light flexible leather armor and a curved saber hilt
barely visible behind his shoulder.

He looks agile, patient, opportunistic and dangerous.
Distinct triangular hood silhouette.

Primary colors: charcoal black, muted burgundy,
dark plum and cold steel.
```

### Стрілець

[Картка Стрільця](../../content/enemies/archer.md) · `archer` · [Оригінал портрета](../../assets/source/portraits/archer.png)

```text
CHARACTER:
An experienced human bandit archer and urban marksman.

A lean weathered man with short sandy hair,
light stubble, a narrow face and sharp observant eyes.
A calm, patient and calculating expression.

Wearing a faded olive green hood pushed back slightly,
worn leather armor and a muted ochre scarf.
Several clearly visible arrow feathers rising
above one shoulder.

Primary colors: forest green, ochre yellow,
worn brown leather and muted copper.
```

## Анімація Шипа

**Чернетка для [BL022](../BACKLOG.md#bl022-анімовані-портрети).** Додай [оригінал Шипа](../../assets/source/portraits/shyp.png) як початковий кадр. Для кожного руху використовуй той самий оригінал. Збережи результат окремо від [статичного портрета](../../assets/runtime/portraits/shyp.webp). Запропоновані тривалості потрібні для порівняння.

```text
Animate the supplied square portrait of Shyp, a dark-furred blink dog with
turquoise eyes and a thorn vine. Preserve his exact markings, muzzle shape,
eye color, gaze direction, painterly texture, lighting and framing.
Lock the camera and background. Keep the mouth closed. Keep both ear tips
in frame. No camera motion, global scaling, new objects, text or sound.

IDLE — 4 seconds. One gentle breath moves the chest fur. Blink once
near the middle. Keep the ears relaxed. Return to the starting pose
and breathing phase for a seamless loop.
```

Для другої проби заміни абзац `IDLE` на такий.

```text
TURN START — 1 second. The ear closer to the viewer perks up slightly,
the other follows a beat later. Both settle back into the original pose.
Keep the eyes open and the head still. Play once.
```

Для проби в грі підготувати локальні кадри з однаковими межами. Відтворення не потребує запиту до моделі під час бою. Для кола використати [наявне кадрування Шипа](../../engine/src/ui/portraits.ts).

## Перевірка перед додаванням у гру

- **Оригінал.** Збережи квадратний PNG в `assets/source/portraits/<profileId>.png`. Цільовий розмір у промпті становить 1024 × 1024. Більші квадратні зображення також підходять. Усі п’ять оригіналів мають 1254 × 1254 пікселі.
- **Читабельність.** Перевір обличчя в круглій фішці 48 × 48 та у квадраті 32 × 32 для мобільної черги ходів. Очі, вуха й характерні риси мають залишатися видимими. Рамку, стрілку погляду й шкалу здоров’я додає гра.
- **Експорт.** Розміри в промпті слугують орієнтирами для генерації. Зараз гра використовує одну [ігрову копію WebP](../../assets/source/portraits/README.md) 512 × 512 у `assets/runtime/portraits/<profileId>.webp`. Збережи весь квадрат. Наближення й позицію для круглої фішки налаштуй окремо в [portraits.ts](../../engine/src/ui/portraits.ts).

[Візуальна специфікація](../art/README.md) · [Геймдизайн документ](GDD.md#візуальна-та-звукова-подача)

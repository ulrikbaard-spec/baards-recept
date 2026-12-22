import { describe, expect, it } from 'vitest';
import { SEED_RECIPES } from '@/data/seedRecipes';
import {
  findPossibleDuplicate,
  mapCategoryToSwedish,
  parseIngredientLine,
  parseIsoDurationMinutes,
  parseJsonLdRecipe,
  parseRawRecipeText,
} from './recipeParser';

describe('recipeParser', () => {
  it('tolkar ISO-tider och texttider till minuter', () => {
    expect(parseIsoDurationMinutes('PT15M')).toBe(15);
    expect(parseIsoDurationMinutes('PT1H20M')).toBe(80);
    expect(parseIsoDurationMinutes('P0DT45M')).toBe(45);
    expect(parseIsoDurationMinutes('30 min')).toBe(30);
    expect(parseIsoDurationMinutes(null)).toBeNull();
  });

  it('tolkar svenska ingrediensrader med intervall, bråk och noteringar', () => {
    expect(parseIngredientLine('2–3 klyftor vitlök, finhackade')).toMatchObject({
      quantity: 2,
      quantity_max: 3,
      unit: 'klyftor',
      item: 'vitlök',
      note: 'finhackade',
    });

    expect(parseIngredientLine('2,5 dl vetemjöl')).toMatchObject({
      quantity: 2.5,
      quantity_max: null,
      unit: 'dl',
      item: 'vetemjöl',
    });

    expect(parseIngredientLine('• 400 g pasta (rigatoni)')).toMatchObject({
      quantity: 400,
      unit: 'g',
      item: 'pasta',
      note: 'rigatoni',
    });

    expect(parseIngredientLine('Salt och svartpeppar efter smak')).toMatchObject({
      quantity: null,
      quantity_max: null,
      unit: null,
      item: 'Salt och svartpeppar efter smak',
    });
  });

  it('extraherar recept från HTML med schema.org JSON-LD (@graph + HowToSection)', () => {
    const sampleHtml = `
      <html><head>
      <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@graph": [
          { "@type": "WebPage", "name": "Test" },
          {
            "@type": "Recipe",
            "name": "Krämig svamppasta",
            "recipeCategory": "Huvudrätt",
            "recipeYield": "4 portioner",
            "prepTime": "PT10M",
            "cookTime": "PT20M",
            "keywords": "Snabb, Vegetarisk, Pasta",
            "image": { "@type": "ImageObject", "url": "https://example.com/pasta.jpg" },
            "publisher": { "@type": "Organization", "name": "Arla" },
            "recipeIngredient": [
              "400 g pasta",
              "250 g champinjoner, skivade",
              "2,5 dl vispgrädde"
            ],
            "recipeInstructions": [
              {
                "@type": "HowToSection",
                "name": "Tillagning",
                "itemListElement": [
                  { "@type": "HowToStep", "text": "Koka pastan enligt förpackningen." },
                  { "@type": "HowToStep", "text": "Stek svampen och häll på grädden." }
                ]
              }
            ]
          }
        ]
      }
      </script>
      </head><body></body></html>
    `;

    const draft = parseJsonLdRecipe(sampleHtml, 'https://www.arla.se/recept/svamppasta');
    expect(draft).not.toBeNull();
    expect(draft!.title).toBe('Krämig svamppasta');
    expect(draft!.category).toBe('Huvudrätt');
    expect(draft!.servings).toBe(4);
    expect(draft!.prep_minutes).toBe(10);
    expect(draft!.cook_minutes).toBe(20);
    expect(draft!.source_name).toBe('Arla');
    expect(draft!.image_url).toBe('https://example.com/pasta.jpg');
    expect(draft!.tags).toEqual(['snabb', 'vegetarisk', 'pasta']);
    expect(draft!.ingredients).toHaveLength(3);
    expect(draft!.ingredients[1]).toMatchObject({
      quantity: 250,
      unit: 'g',
      item: 'champinjoner',
      note: 'skivade',
    });
    expect(draft!.steps).toHaveLength(2);
    expect(draft!.steps[0].instruction).toBe('Koka pastan enligt förpackningen.');
  });

  it('hanterar HTML-kodad application/ld&#x2B;json som på Arla.se', () => {
    const arlaHtml = `
      <script type="application/ld&#x2B;json">
      {
        "@type": "Recipe",
        "name": "Italiensk kycklingpasta",
        "prepTime": "PT00M",
        "cookTime": "PT00M",
        "totalTime": "PT30M",
        "recipeYield": "4 port",
        "recipeCategory": "Huvudrätt, Lunch, Middag",
        "recipeIngredient": [
          "400 g kycklingbröstfilé",
          "2½ dl Kelda® Mellangrädde"
        ],
        "recipeInstructions": [
          {
            "type": "HowToSection",
            "itemListElement": [
              { "@type": "HowToStep", "text": "Koka pastan enligt anvisning." }
            ]
          }
        ]
      }
      </script>
    `;

    const draft = parseJsonLdRecipe(
      arlaHtml,
      'https://www.arla.se/recept/italiensk-kycklingpasta/'
    );
    expect(draft).not.toBeNull();
    expect(draft!.title).toBe('Italiensk kycklingpasta');
    expect(draft!.source_name).toBe('Arla');
    expect(draft!.cook_minutes).toBe(30);
    expect(draft!.ingredients[1]).toMatchObject({
      quantity: 2.5,
      unit: 'dl',
      item: 'Kelda® Mellangrädde',
    });
    expect(draft!.steps).toHaveLength(1);
  });

  it('tolkar inklistrad svensk recepttext med grupp och numrerade steg', () => {
    const rawText = `
      Lax i ugn med citronsås
      4 portioner

      Ingredienser:
      600 g laxfilé
      1 tsk salt
      Sås:
      2 dl crème fraîche
      1 msk citronsaft

      Gör så här:
      1. Sätt ugnen på 200 °C och lägg laxen i en form.
      2. Blanda såsen, häll över laxen och grädda i 20 minuter.
    `;

    const draft = parseRawRecipeText(rawText);
    expect(draft.title).toBe('Lax i ugn med citronsås');
    expect(draft.servings).toBe(4);
    expect(draft.ingredients).toHaveLength(4);
    expect(draft.ingredients[2]).toMatchObject({
      group_name: 'Sås',
      quantity: 2,
      unit: 'dl',
      item: 'crème fraîche',
    });
    expect(draft.steps).toHaveLength(2);
    expect(draft.steps[0].instruction).toContain('200 °C');
  });

  it('hittar möjliga dubbletter bland befintliga recept', () => {
    expect(findPossibleDuplicate('Toast Skagen', SEED_RECIPES)?.id).toBe('toast-skagen');
    expect(findPossibleDuplicate('Kladdkaka', SEED_RECIPES)?.id).toBe('kladdkaka');
    expect(findPossibleDuplicate('Köttbullar med mos', SEED_RECIPES)).toBeUndefined();
  });

  it('hanterar ihopskrivna mått, ca/cirka och fler svenska enheter utan att förstöra vanliga ord', () => {
    expect(parseIngredientLine('2dl matlagningsgrädde')).toMatchObject({
      quantity: 2,
      unit: 'dl',
      item: 'matlagningsgrädde',
    });

    expect(parseIngredientLine('500g kycklingfilé')).toMatchObject({
      quantity: 500,
      unit: 'g',
      item: 'kycklingfilé',
    });

    expect(parseIngredientLine('2 glas vatten')).toMatchObject({
      quantity: 2,
      unit: null,
      item: 'glas vatten',
    });

    expect(parseIngredientLine('ca 10 dl grönsaksbuljong')).toMatchObject({
      quantity: 10,
      unit: 'dl',
      item: 'grönsaksbuljong',
    });

    expect(parseIngredientLine('1 förpackning krossade tomater (ca 400 g)')).toMatchObject({
      quantity: 1,
      unit: 'förp',
      item: 'krossade tomater',
      note: 'ca 400 g',
    });

    expect(parseIngredientLine('2 matskedar olivolja')).toMatchObject({
      quantity: 2,
      unit: 'msk',
      item: 'olivolja',
    });
  });

  it('slår ihop brutna två-rads-ingredienser och ignorerar skräprader', () => {
    const messyText = `
      Hem
      Krämig potatis- och purjolökssoppa
      Antal portioner
      4 portioner
      Ingredienser:
      600 g potatis
      1 msk
      olja
      3 dl
      vispgrädde
      ca 10 dl
      grönsaksbuljong
      1 förpackning frysta ärter (med extra lång parentesbeskrivning som passerar 90 tecken totalt utan att bryta listan)
      1 tsk torkad timjan
      Så här gör du:
      1. Fräs allt och koka i 20 minuter.
    `;

    const draft = parseRawRecipeText(messyText);
    expect(draft.title).toBe('Krämig potatis- och purjolökssoppa');
    expect(draft.servings).toBe(4);
    expect(draft.ingredients).toHaveLength(6);
    expect(draft.ingredients[1]).toMatchObject({
      quantity: 1,
      unit: 'msk',
      item: 'olja',
    });
    expect(draft.ingredients[2]).toMatchObject({
      quantity: 3,
      unit: 'dl',
      item: 'vispgrädde',
    });
    expect(draft.ingredients[3]).toMatchObject({
      quantity: 10,
      unit: 'dl',
      item: 'grönsaksbuljong',
    });
    expect(draft.ingredients[4]).toMatchObject({
      quantity: 1,
      unit: 'förp',
    });
    expect(draft.ingredients[5]).toMatchObject({
      quantity: 1,
      unit: 'tsk',
      item: 'torkad timjan',
    });
    expect(draft.steps).toHaveLength(1);
    expect(draft.steps[0].instruction).toBe('Fräs allt och koka i 20 minuter.');
  });

  it('mappar godisrelaterade recept till kategorin Godis', () => {
    expect(mapCategoryToSwedish('Godis', 'Hemgjord kola')).toBe('Godis');
    expect(mapCategoryToSwedish('', 'Knäck med mandel')).toBe('Godis');
    expect(mapCategoryToSwedish('Dessert', 'Chokladfudge')).toBe('Godis');
    expect(mapCategoryToSwedish('Candy', 'Saltkaramell')).toBe('Godis');
  });
});

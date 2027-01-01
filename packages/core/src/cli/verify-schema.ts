// SPDX-License-Identifier: Apache-2.0

import {
  CANVAS_ASPECT_RATIOS,
  CANVAS_PRESETS,
  estimateRgbaBytes,
  SAMPLE_EDITORIAL_HORIZONTAL,
  SAMPLE_MANUSCRIPT_GRID,
  SAMPLE_TEMPLATES,
  validateTemplateSchema,
} from '../index.js';

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function main(): void {
  console.log('=== 小纸头 (xiaozhitou) v0.0.1 Schema & Preset CLI Verification ===\n');

  console.log('1) Fixed Canvas Presets (ADR-008):');
  for (const ratio of CANVAS_ASPECT_RATIOS) {
    const p = CANVAS_PRESETS[ratio];
    const hdMb = formatMb(estimateRgbaBytes(ratio, 'hd'));
    console.log(
      `   - ${ratio.padEnd(4)} | 1x: ${p.logical.width}x${p.logical.height} | 2x(Standard): ${p.standard.width}x${p.standard.height} | 3x(HD): ${p.hd.width}x${p.hd.height} (~${hdMb} RGBA)`,
    );
  }

  let failed = false;

  console.log('\n2) Built-in Sample Templates Validation:');
  for (const tpl of SAMPLE_TEMPLATES) {
    const res = validateTemplateSchema(tpl);
    if (res.ok) {
      console.log(
        `   [PASS] ${tpl.id} (${tpl.name}) — mode=${tpl.bodyLayout.mode}, ratios=[${tpl.supportedAspectRatios.join(', ')}]`,
      );
    } else {
      failed = true;
      console.error(`   [FAIL] ${tpl.id}:`);
      for (const issue of res.errors) {
        console.error(`          - [${issue.code}] ${issue.path}: ${issue.message}`);
      }
    }
  }

  console.log('\n3) Negative ADR Guardrail Checks (must be rejected):');
  const negativeCases: ReadonlyArray<{
    readonly label: string;
    readonly expectedCode: string;
    readonly payload: unknown;
  }> = [
    {
      label: 'ADR-003: Reject wrap image inside grid mode',
      expectedCode: 'UNSUPPORTED_MODE_INTERACTION',
      payload: {
        ...structuredClone(SAMPLE_MANUSCRIPT_GRID),
        layouts: {
          ...structuredClone(SAMPLE_MANUSCRIPT_GRID.layouts),
          '3:4': {
            ...structuredClone(SAMPLE_MANUSCRIPT_GRID.layouts['3:4']),
            foregroundImages: [
              {
                id: 'bad-grid-wrap',
                source: { type: 'single', src: '/bad.png' },
                pageScope: 'first',
                renderRect: { x: 45, y: 120, width: 90, height: 90 },
                interaction: 'wrap',
                wrapSide: 'left',
              },
            ],
          },
        },
      },
    },
    {
      label: 'ADR-004: Reject centered wrap image splitting text into two columns',
      expectedCode: 'WRAP_NOT_SINGLE_SIDE',
      payload: {
        ...structuredClone(SAMPLE_EDITORIAL_HORIZONTAL),
        layouts: {
          ...structuredClone(SAMPLE_EDITORIAL_HORIZONTAL.layouts),
          '3:4': {
            ...structuredClone(SAMPLE_EDITORIAL_HORIZONTAL.layouts['3:4']),
            foregroundImages: [
              {
                id: 'bad-center-wrap',
                source: { type: 'single', src: '/center.png' },
                pageScope: 'first',
                renderRect: { x: 200, y: 200, width: 140, height: 140 },
                interaction: 'wrap',
                wrapSide: 'left',
              },
            ],
          },
        },
      },
    },
    {
      label: 'ADR-003: Reject paperPattern inside grid mode',
      expectedCode: 'PAPER_PATTERN_IN_GRID_MODE',
      payload: {
        ...structuredClone(SAMPLE_MANUSCRIPT_GRID),
        layouts: {
          ...structuredClone(SAMPLE_MANUSCRIPT_GRID.layouts),
          '3:4': {
            ...structuredClone(SAMPLE_MANUSCRIPT_GRID.layouts['3:4']),
            paperPattern: {
              region: 'body',
              pattern: {
                type: 'ruled-horizontal',
                spacing: 30,
                color: '#CCCCCC',
                lineWidth: 1,
              },
            },
          },
        },
      },
    },
    {
      label: 'ADR-008: Reject unsupported canvas aspect ratio (16:9)',
      expectedCode: 'UNKNOWN_ASPECT_RATIO',
      payload: {
        ...structuredClone(SAMPLE_EDITORIAL_HORIZONTAL),
        supportedAspectRatios: ['3:4', '16:9'],
      },
    },
  ];

  for (const testCase of negativeCases) {
    const res = validateTemplateSchema(testCase.payload);
    if (!res.ok && res.errors.some((e) => e.code === testCase.expectedCode)) {
      console.log(`   [PASS] ${testCase.label} -> caught ${testCase.expectedCode}`);
    } else {
      failed = true;
      console.error(`   [FAIL] ${testCase.label} -> expected ${testCase.expectedCode}`);
    }
  }

  if (failed) {
    console.error('\nVerification FAILED.');
    process.exit(1);
  }

  console.log('\nAll v0.0.1 schema and preset checks PASSED.');
}

main();

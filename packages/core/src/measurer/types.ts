// SPDX-License-Identifier: Apache-2.0

export interface FontSpec {
  readonly family: string;
  readonly size: number;
  readonly weight: 400 | 500 | 600 | 700;
  readonly style: 'normal' | 'italic';
}

export interface TextMeasurement {
  readonly width: number;
  readonly ascent: number;
  readonly descent: number;
}

export interface FontMeasurer {
  measure(text: string, font: FontSpec): TextMeasurement;
}

/** A heading as Astro's render() returns it, for the table of contents. */
export interface TocHeading {
  readonly depth: number;
  readonly slug: string;
  readonly text: string;
}

import { expect, test } from '@playwright/test';
import { blogPosts, blogSectionText } from '../src/blog';
import { loadEnglish, translatePortfolioText } from '../src/i18n/PortfolioLanguage';

test('rewritten copy has English text and stable section anchors', async () => {
  await loadEnglish();
  expect(blogPosts).toHaveLength(8);
  for (const post of blogPosts) {
    expect(post.sections.every(section => section.anchor)).toBe(true);
    for (const text of [post.title, post.excerpt, post.intro, post.readingTime, ...post.sections.flatMap(section => [section.title, ...blogSectionText(section)])]) {
      expect(translatePortfolioText(text), text).not.toMatch(/[\u3400-\u9fff]/u);
    }
  }
});

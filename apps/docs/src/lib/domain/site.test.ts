import assert from 'node:assert/strict'
import { describe, test } from 'vitest'
import { DocumentTitle, SITE_NAME } from './site'

describe('DocumentTitle.forPage', () => {
  test('uses only the site name for the home page', () => {
    assert.equal(DocumentTitle.forPage('Shumoku', true), SITE_NAME)
  })

  test('appends the site name to article titles', () => {
    assert.equal(DocumentTitle.forPage('Getting started', false), 'Getting started · Shumoku Docs')
  })

  test('does not duplicate the site name', () => {
    assert.equal(DocumentTitle.forPage(SITE_NAME, false), SITE_NAME)
  })
})

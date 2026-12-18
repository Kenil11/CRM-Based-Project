import { expect, it } from 'vitest'
import { appModules } from '../registry'

it('AC-01 registers Typing Test for all roles without replacing the original modules', () => {
  const typing = appModules.find(app => app.id === 'typing')
  expect(typing).toMatchObject({
    label: 'Typing Test',
    path: '/typing',
    roles: expect.arrayContaining(['admin', 'editor', 'viewer']),
    commands: expect.arrayContaining([expect.objectContaining({ path: '/typing' })]),
    routes: expect.arrayContaining([expect.objectContaining({ path: 'typing/*' })])
  })
  expect(appModules.map(app => app.id)).toEqual(expect.arrayContaining([
    'documents', 'notes', 'spreadsheets', 'whiteboards'
  ]))
})

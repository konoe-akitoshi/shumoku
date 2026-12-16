import { describe, expect, it, vi } from 'vitest'
import { interfaceOfItemName, keyBracket, withoutAlias } from './interface-name.js'
import { ZabbixPlugin } from './plugin.js'

/**
 * Which interface a traffic item belongs to. Zabbix's own SNMP interface templates key an item by
 * the counter and the interface index (`net.if.in[ifHCInOctets.10]`); only the item's name says the
 * interface (`Interface Ethernet10(alias): Bits received`). Reading the bracket made every such
 * item an interface called `ifHCInOctets.10`, which no port is, so its link could not be mapped.
 */
function pluginWith(items: { key_: string; name: string }[]): ZabbixPlugin {
  const plugin = new ZabbixPlugin()
  const apiRequest = vi.fn(async () =>
    items.map((it, i) => ({
      itemid: String(i + 1),
      hostid: '1',
      lastvalue: '0',
      units: 'bps',
      ...it,
    })),
  )
  ;(plugin as unknown as { apiRequest: typeof apiRequest }).apiRequest = apiRequest
  return plugin
}

describe('the interface a traffic item belongs to', () => {
  it('is read from the item name when the key names a counter and an index', async () => {
    const plugin = pluginWith([
      {
        key_: 'net.if.in[ifHCInOctets.10]',
        name: 'Interface Ethernet10(to-SPG9000-PTP1): Bits received',
      },
      {
        key_: 'net.if.out[ifHCOutOctets.10]',
        name: 'Interface Ethernet10(to-SPG9000-PTP1): Bits sent',
      },
      { key_: 'net.if.in[ifHCInOctets.20]', name: 'Interface Vlan20(): Bits received' },
    ])
    const names = (await plugin.getHostItems('1')).map((i) => i.interfaceName)
    expect(names).toEqual(['Ethernet10', 'Ethernet10', 'Vlan20'])
  })

  it('is the key bracket when the bracket names the interface', async () => {
    const plugin = pluginWith([
      { key_: 'net.if.in[eth0]', name: 'Interface eth0: Bits received' },
      { key_: 'ifHCInOctets[GigabitEthernet1/0/1]', name: 'GigabitEthernet1/0/1 in' },
      { key_: 'net.if.in[eth0.100]', name: 'Interface eth0.100: Bits received' },
    ])
    const names = (await plugin.getHostItems('1')).map((i) => i.interfaceName)
    expect(names).toEqual(['eth0', 'GigabitEthernet1/0/1', 'eth0.100'])
  })
})

describe('reading the name out of a key or an item name', () => {
  it('takes a key bracket from the first [ to the last ]', () => {
    expect(keyBracket('net.if.in[eth0]')).toBe('eth0')
    expect(keyBracket('a[b[c]d]')).toBe('b[c]d')
    expect(keyBracket('a[]')).toBeUndefined()
    expect(keyBracket('net.if.in')).toBeUndefined()
  })

  it('drops one trailing alias', () => {
    expect(withoutAlias('Gi1/0/1 (uplink)')).toBe('Gi1/0/1')
    expect(withoutAlias('eth0')).toBe('eth0')
    expect(withoutAlias('a (b) (c)')).toBe('a (b)')
  })

  it('ends the name at an alias even when the alias holds ": "', () => {
    expect(interfaceOfItemName('Interface eth0(to: core): Bits received')).toBe('eth0')
    expect(interfaceOfItemName('Interface 1:1: Bits received')).toBe('1:1')
    expect(interfaceOfItemName('Bits received')).toBe('Bits received')
  })

  it('reads as the regular expressions it replaced did around spacing and line breaks', () => {
    // The spacing gives back its last character, so a blank interface reads as ''.
    expect(interfaceOfItemName('Interface  : x')).toBe('')
    expect(interfaceOfItemName('Interface : x')).toBe('Interface : x')
    // A name and its alias lie on one line, and so do a key's brackets.
    expect(interfaceOfItemName('Interface eth0\n: x')).toBe('Interface eth0\n: x')
    expect(interfaceOfItemName('Interface eth0(a\nb): x')).toBe('Interface eth0(a\nb): x')
    expect(keyBracket('a[b\n]c[d]')).toBe('d')
  })

  it('reads a long name in linear time', () => {
    const name = `Interface ${'a('.repeat(50_000)}`
    const started = performance.now()
    expect(interfaceOfItemName(name)).toBe(name)
    expect(withoutAlias('('.repeat(50_000))).toBe('('.repeat(50_000))
    expect(performance.now() - started).toBeLessThan(1000)
  })
})

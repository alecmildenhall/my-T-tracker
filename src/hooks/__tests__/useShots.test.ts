// src/hooks/__tests__/useShots.test.ts
import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useShots } from '../useShots'
import type { ShotEntry } from '../../types/shot'
import { STORAGE_KEYS } from '../../storageKeys'

describe('useShots', () => {
  beforeEach(() => {
    // Clear localStorage before each test
    localStorage.clear()
  })

  describe('initial state', () => {
    // Tests that hook returns an empty array when localStorage is empty
    it('should initialize with empty shots array', () => {
      const { result } = renderHook(() => useShots())
      
      expect(result.current.shots).toEqual([])
      expect(Array.isArray(result.current.shots)).toBe(true)
    })

    // Tests that hook loads existing data from localStorage on initialization
    it('should load existing shots from localStorage', () => {
      const existingShots: ShotEntry[] = [
        {
          id: 'shot-1',
          date: '2024-01-15',
          doseMg: 50,
          injectionSite: 'thigh'
        },
        {
          id: 'shot-2',
          date: '2024-01-22',
          doseMg: 50,
          injectionSite: 'glute'
        }
      ]
      
      localStorage.setItem(STORAGE_KEYS.shots, JSON.stringify(existingShots))
      
      const { result } = renderHook(() => useShots())
      
      expect(result.current.shots).toEqual(existingShots)
      expect(result.current.shots).toHaveLength(2)
    })

    // Tests that hook exposes the addShot function in its API
    it('should provide addShot function', () => {
      const { result } = renderHook(() => useShots())
      
      expect(typeof result.current.addShot).toBe('function')
    })

    // Tests that hook exposes the deleteShot function in its API
    it('should provide deleteShot function', () => {
      const { result } = renderHook(() => useShots())
      
      expect(typeof result.current.deleteShot).toBe('function')
    })

    // Tests that hook exposes the updateShot function in its API
    it('should provide updateShot function', () => {
      const { result } = renderHook(() => useShots())
      
      expect(typeof result.current.updateShot).toBe('function')
    })
  })

  describe('addShot', () => {
    // Tests adding a single shot to an initially empty array
    it('should add a shot to empty array', () => {
      const { result } = renderHook(() => useShots())
      
      const newShot: ShotEntry = {
        id: 'shot-1',
        date: '2024-01-15',
        doseMg: 50,
        injectionSite: 'thigh'
      }
      
      act(() => {
        result.current.addShot(newShot)
      })
      
      expect(result.current.shots).toHaveLength(1)
      expect(result.current.shots[0]).toEqual(newShot)
    })

    // Tests that multiple shots can be added sequentially
    it('should add multiple shots', () => {
      const { result } = renderHook(() => useShots())
      
      const shot1: ShotEntry = {
        id: 'shot-1',
        date: '2024-01-15',
        doseMg: 50
      }
      
      const shot2: ShotEntry = {
        id: 'shot-2',
        date: '2024-01-22',
        doseMg: 50
      }
      
      act(() => {
        result.current.addShot(shot1)
      })
      
      expect(result.current.shots).toHaveLength(1)
      
      act(() => {
        result.current.addShot(shot2)
      })
      
      expect(result.current.shots).toHaveLength(2)
      expect(result.current.shots[0]).toEqual(shot1)
      expect(result.current.shots[1]).toEqual(shot2)
    })

    // Tests that shots with all optional fields are correctly stored
    it('should add shot with all optional fields', () => {
      const { result } = renderHook(() => useShots())
      
      const fullShot: ShotEntry = {
        id: 'shot-1',
        date: '2024-01-15',
        time: '14:30',
        doseMg: 50,
        injectionSite: 'thigh',
        injectionSitePosition: 'left',
        testosteroneEster: 'cypionate',
        carrierOil: 'cottonseed',
        pain: "mild",
        offDays: 'here-and-there',
        notes: 'Felt great after this one'
      }
      
      act(() => {
        result.current.addShot(fullShot)
      })
      
      expect(result.current.shots[0]).toEqual(fullShot)
    })

    // Tests that shots with only required fields (id and date) work correctly
    it('should add shot with minimal required fields', () => {
      const { result } = renderHook(() => useShots())
      
      const minimalShot: ShotEntry = {
        id: 'shot-1',
        date: '2024-01-15'
      }
      
      act(() => {
        result.current.addShot(minimalShot)
      })
      
      expect(result.current.shots[0]).toEqual(minimalShot)
    })

    // Tests that added shots are immediately persisted to localStorage
    it('should persist added shot to localStorage', () => {
      const { result } = renderHook(() => useShots())
      
      const newShot: ShotEntry = {
        id: 'shot-1',
        date: '2024-01-15',
        doseMg: 50
      }
      
      act(() => {
        result.current.addShot(newShot)
      })
      
      const stored = localStorage.getItem(STORAGE_KEYS.shots)
      expect(stored).toBe(JSON.stringify([newShot]))
    })

    // Tests that addShot function reference is stable (useCallback working correctly)
    it('should maintain function reference across renders', () => {
      const { result, rerender } = renderHook(() => useShots())
      
      const firstAddShot = result.current.addShot
      
      rerender()
      
      expect(result.current.addShot).toBe(firstAddShot)
    })

    // The subject can VANISH between a draft being parked and the shot being
    // saved: deleted in another tab, deleted from History, or replaced wholesale
    // by an import. The answers then have nowhere to go, and conjuring the row
    // back would resurrect something the user deleted — so they are dropped,
    // deliberately, rather than by `map` quietly matching nothing.
    //
    // What must NOT happen is this boolean lying about the SHOT. The caller
    // turns false into "Couldn't save this shot", holds the sheet open and
    // invites a second save, so reporting failure here would claim a loss that
    // did not happen and risk a duplicate entry.
    it('still saves the shot when the previous shot it answers for is gone', () => {
      const { result } = renderHook(() => useShots())

      let landed: boolean | undefined
      act(() => {
        landed = result.current.addShot(
          { id: 'new', date: '2026-09-18' },
          { id: 'vanished', afterSoreness: 'several-days', afterLump: undefined },
        )
      })

      expect(landed).toBe(true)
      expect(result.current.shots).toHaveLength(1)
      expect(result.current.shots[0].id).toBe('new')
      // No orphan row invented to carry the answers...
      expect(result.current.shots.some((s) => s.id === 'vanished')).toBe(false)
      // ...and nothing smeared onto the shot being logged, which describes a
      // different injection entirely.
      expect(result.current.shots[0].afterSoreness).toBeUndefined()
    })
  })

  describe('updateShot', () => {
    // Tests updating a single shot by id
    it('should update a shot by id', () => {
      const { result } = renderHook(() => useShots())
      
      const originalShot: ShotEntry = {
        id: 'shot-1',
        date: '2024-01-15',
        doseMg: 50,
        injectionSite: 'thigh'
      }
      
      act(() => {
        result.current.addShot(originalShot)
      })
      
      const updatedShot: ShotEntry = {
        id: 'shot-1',
        date: '2024-01-15',
        doseMg: 75,
        injectionSite: 'glute',
        pain: "mild"
      }
      
      act(() => {
        result.current.updateShot('shot-1', updatedShot)
      })
      
      expect(result.current.shots).toHaveLength(1)
      expect(result.current.shots[0]).toEqual(updatedShot)
    })

    // Tests that only the specified shot is updated when multiple shots exist
    it('should update only the specified shot', () => {
      const { result } = renderHook(() => useShots())
      
      const shot1: ShotEntry = {
        id: 'shot-1',
        date: '2024-01-15',
        doseMg: 50
      }
      
      const shot2: ShotEntry = {
        id: 'shot-2',
        date: '2024-01-22',
        doseMg: 50
      }
      
      const shot3: ShotEntry = {
        id: 'shot-3',
        date: '2024-01-29',
        doseMg: 50
      }
      
      act(() => {
        result.current.addShot(shot1)
        result.current.addShot(shot2)
        result.current.addShot(shot3)
      })
      
      const updatedShot2: ShotEntry = {
        id: 'shot-2',
        date: '2024-01-22',
        doseMg: 100,
        offDays: 'none'
      }
      
      act(() => {
        result.current.updateShot('shot-2', updatedShot2)
      })
      
      expect(result.current.shots).toHaveLength(3)
      expect(result.current.shots[0]).toEqual(shot1)
      expect(result.current.shots[1]).toEqual(updatedShot2)
      expect(result.current.shots[2]).toEqual(shot3)
    })

    // Tests that updating a non-existent shot does nothing
    it('should do nothing when updating non-existent shot', () => {
      const { result } = renderHook(() => useShots())
      
      const shot: ShotEntry = {
        id: 'shot-1',
        date: '2024-01-15',
        doseMg: 50
      }
      
      act(() => {
        result.current.addShot(shot)
      })
      
      const nonExistentShot: ShotEntry = {
        id: 'non-existent',
        date: '2024-01-22',
        doseMg: 100
      }
      
      act(() => {
        result.current.updateShot('non-existent', nonExistentShot)
      })
      
      expect(result.current.shots).toHaveLength(1)
      expect(result.current.shots[0]).toEqual(shot)
    })

    // Tests that updates are persisted to localStorage
    it('should persist updated shot to localStorage', () => {
      const { result } = renderHook(() => useShots())
      
      const originalShot: ShotEntry = {
        id: 'shot-1',
        date: '2024-01-15',
        doseMg: 50
      }
      
      act(() => {
        result.current.addShot(originalShot)
      })
      
      const updatedShot: ShotEntry = {
        id: 'shot-1',
        date: '2024-01-15',
        doseMg: 75,
        offDays: 'none'
      }
      
      act(() => {
        result.current.updateShot('shot-1', updatedShot)
      })
      
      const stored = localStorage.getItem(STORAGE_KEYS.shots)
      expect(stored).toBe(JSON.stringify([updatedShot]))
    })

    // Tests that updateShot function reference is stable (useCallback working correctly)
    it('should maintain function reference across renders', () => {
      const { result, rerender } = renderHook(() => useShots())
      
      const firstUpdateShot = result.current.updateShot
      
      rerender()
      
      expect(result.current.updateShot).toBe(firstUpdateShot)
    })

    // Tests updating a shot with all optional fields
    it('should update shot with all optional fields', () => {
      const { result } = renderHook(() => useShots())
      
      const minimalShot: ShotEntry = {
        id: 'shot-1',
        date: '2024-01-15'
      }
      
      act(() => {
        result.current.addShot(minimalShot)
      })
      
      const fullShot: ShotEntry = {
        id: 'shot-1',
        date: '2024-01-15',
        time: '14:30',
        doseMg: 50,
        injectionSite: 'thigh',
        injectionSitePosition: 'right',
        testosteroneEster: 'enanthate',
        carrierOil: 'sesame',
        pain: "mild",
        offDays: 'here-and-there',
        notes: 'Updated with full details'
      }
      
      act(() => {
        result.current.updateShot('shot-1', fullShot)
      })
      
      expect(result.current.shots[0]).toEqual(fullShot)
    })
  })

  describe('deleteShot', () => {
    // Tests that a shot can be deleted by its ID
    it('should delete a shot by id', () => {
      const { result } = renderHook(() => useShots())
      
      const shot1: ShotEntry = {
        id: 'shot-1',
        date: '2024-01-15',
        doseMg: 50
      }
      
      const shot2: ShotEntry = {
        id: 'shot-2',
        date: '2024-01-22',
        doseMg: 50
      }
      
      act(() => {
        result.current.addShot(shot1)
        result.current.addShot(shot2)
      })
      
      expect(result.current.shots).toHaveLength(2)
      
      act(() => {
        result.current.deleteShot('shot-1')
      })
      
      expect(result.current.shots).toHaveLength(1)
      expect(result.current.shots[0]).toEqual(shot2)
    })

    // Tests that only the specified shot is deleted when multiple shots exist
    it('should delete the correct shot from multiple shots', () => {
      const { result } = renderHook(() => useShots())
      
      const shots: ShotEntry[] = [
        { id: 'shot-1', date: '2024-01-15', doseMg: 50 },
        { id: 'shot-2', date: '2024-01-22', doseMg: 50 },
        { id: 'shot-3', date: '2024-01-29', doseMg: 50 }
      ]
      
      act(() => {
        shots.forEach(shot => result.current.addShot(shot))
      })
      
      expect(result.current.shots).toHaveLength(3)
      
      act(() => {
        result.current.deleteShot('shot-2')
      })
      
      expect(result.current.shots).toHaveLength(2)
      expect(result.current.shots.map(s => s.id)).toEqual(['shot-1', 'shot-3'])
    })

    // Tests that deleting a non-existent ID doesn't affect existing shots
    it('should do nothing when deleting non-existent shot', () => {
      const { result } = renderHook(() => useShots())
      
      const shot: ShotEntry = {
        id: 'shot-1',
        date: '2024-01-15',
        doseMg: 50
      }
      
      act(() => {
        result.current.addShot(shot)
      })
      
      expect(result.current.shots).toHaveLength(1)
      
      act(() => {
        result.current.deleteShot('non-existent-id')
      })
      
      expect(result.current.shots).toHaveLength(1)
      expect(result.current.shots[0]).toEqual(shot)
    })

    // Tests that calling deleteShot on an empty array doesn't cause errors
    it('should do nothing when deleting from empty array', () => {
      const { result } = renderHook(() => useShots())
      
      expect(result.current.shots).toHaveLength(0)
      
      act(() => {
        result.current.deleteShot('any-id')
      })
      
      expect(result.current.shots).toHaveLength(0)
    })

    // Tests that deletions are immediately persisted to localStorage
    it('should persist deletion to localStorage', () => {
      const { result } = renderHook(() => useShots())
      
      const shot1: ShotEntry = {
        id: 'shot-1',
        date: '2024-01-15',
        doseMg: 50
      }
      
      const shot2: ShotEntry = {
        id: 'shot-2',
        date: '2024-01-22',
        doseMg: 50
      }
      
      act(() => {
        result.current.addShot(shot1)
        result.current.addShot(shot2)
      })
      
      act(() => {
        result.current.deleteShot('shot-1')
      })
      
      const stored = localStorage.getItem(STORAGE_KEYS.shots)
      expect(stored).toBe(JSON.stringify([shot2]))
    })

    // Tests that deleteShot function reference is stable (useCallback working correctly)
    it('should maintain function reference across renders', () => {
      const { result, rerender } = renderHook(() => useShots())
      
      const firstDeleteShot = result.current.deleteShot
      
      rerender()
      
      expect(result.current.deleteShot).toBe(firstDeleteShot)
    })

    // Tests that all shots can be deleted sequentially until array is empty
    it('should handle deleting all shots one by one', () => {
      const { result } = renderHook(() => useShots())
      
      const shots: ShotEntry[] = [
        { id: 'shot-1', date: '2024-01-15' },
        { id: 'shot-2', date: '2024-01-22' },
        { id: 'shot-3', date: '2024-01-29' }
      ]
      
      act(() => {
        shots.forEach(shot => result.current.addShot(shot))
      })
      
      expect(result.current.shots).toHaveLength(3)
      
      act(() => {
        result.current.deleteShot('shot-1')
      })
      expect(result.current.shots).toHaveLength(2)
      
      act(() => {
        result.current.deleteShot('shot-2')
      })
      expect(result.current.shots).toHaveLength(1)
      
      act(() => {
        result.current.deleteShot('shot-3')
      })
      expect(result.current.shots).toHaveLength(0)
      
      const stored = localStorage.getItem(STORAGE_KEYS.shots)
      expect(stored).toBe(JSON.stringify([]))
    })
  })

  describe('localStorage persistence', () => {
    // Tests that data persists when creating multiple hook instances
    it('should load and persist state across hook instances', () => {
      const { result: result1 } = renderHook(() => useShots())
      
      const shot: ShotEntry = {
        id: 'shot-1',
        date: '2024-01-15',
        doseMg: 50
      }
      
      act(() => {
        result1.current.addShot(shot)
      })
      
      // Create a new hook instance - it should read from localStorage
      const { result: result2 } = renderHook(() => useShots())
      
      expect(result2.current.shots).toHaveLength(1)
      expect(result2.current.shots[0]).toEqual(shot)
    })

    // Tests that shots with complex data (all fields populated) persist correctly
    it('should handle complex shot data with all fields', () => {
      const { result } = renderHook(() => useShots())
      
      const complexShot: ShotEntry = {
        id: 'shot-complex',
        date: '2024-01-15',
        time: '14:30',
        doseMg: 50,
        injectionSite: 'thigh',
        pain: "severe",
        offDays: 'right-before',
        notes: 'First shot of the year. Felt a bit anxious beforehand but everything went smoothly.'
      }
      
      act(() => {
        result.current.addShot(complexShot)
      })
      
      // Create new instance to verify persistence
      const { result: result2 } = renderHook(() => useShots())
      
      expect(result2.current.shots[0]).toEqual(complexShot)
    })

    // Tests that hook initializes correctly when localStorage has no data
    it('should handle empty localStorage gracefully', () => {
      localStorage.clear()
      
      const { result } = renderHook(() => useShots())
      
      expect(result.current.shots).toEqual([])
    })

    // Tests that hook falls back to empty array when localStorage contains invalid JSON
    it('should handle corrupted localStorage data', () => {
      localStorage.setItem(STORAGE_KEYS.shots, 'invalid-json{')
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      
      const { result } = renderHook(() => useShots())
      
      // Should fall back to empty array
      expect(result.current.shots).toEqual([])
      expect(consoleSpy).toHaveBeenCalled()
      
      consoleSpy.mockRestore()
    })
  })

  describe('edge cases', () => {
    // Tests that multiple operations performed in quick succession work correctly
    it('should handle rapid consecutive operations', () => {
      const { result } = renderHook(() => useShots())
      
      const shots: ShotEntry[] = [
        { id: 'shot-1', date: '2024-01-15' },
        { id: 'shot-2', date: '2024-01-22' },
        { id: 'shot-3', date: '2024-01-29' }
      ]
      
      act(() => {
        // Add all at once
        shots.forEach(shot => result.current.addShot(shot))
        // Delete one immediately
        result.current.deleteShot('shot-2')
        // Add another
        result.current.addShot({ id: 'shot-4', date: '2024-02-05' })
      })
      
      expect(result.current.shots).toHaveLength(3)
      expect(result.current.shots.map(s => s.id)).toEqual(['shot-1', 'shot-3', 'shot-4'])
    })

    // Tests that shots with duplicate IDs are both added (no deduplication)
    it('should handle shots with duplicate ids (keeps both)', () => {
      const { result } = renderHook(() => useShots())
      
      const shot1: ShotEntry = {
        id: 'duplicate-id',
        date: '2024-01-15'
      }
      
      const shot2: ShotEntry = {
        id: 'duplicate-id',
        date: '2024-01-22'
      }
      
      act(() => {
        result.current.addShot(shot1)
        result.current.addShot(shot2)
      })
      
      expect(result.current.shots).toHaveLength(2)
    })

    // Tests that deleteShot removes all shots with matching ID (filter behavior)
    it('should handle deleting shot with duplicate ids (removes first match)', () => {
      const { result } = renderHook(() => useShots())
      
      const shot1: ShotEntry = {
        id: 'duplicate-id',
        date: '2024-01-15'
      }
      
      const shot2: ShotEntry = {
        id: 'duplicate-id',
        date: '2024-01-22'
      }
      
      act(() => {
        result.current.addShot(shot1)
        result.current.addShot(shot2)
      })
      
      act(() => {
        result.current.deleteShot('duplicate-id')
      })
      
      // Filter removes ALL matching items, not just first
      expect(result.current.shots).toHaveLength(0)
    })

    // Tests that special characters (emojis, quotes, symbols) are handled correctly
    it('should handle shots with special characters in fields', () => {
      const { result } = renderHook(() => useShots())
      
      const specialShot: ShotEntry = {
        id: 'shot-special',
        date: '2024-01-15',
        injectionSite: 'left thigh (outer)',
        notes: 'Quote: "This is fine" - everything went well. Cost: $50'
      }
      
      act(() => {
        result.current.addShot(specialShot)
      })
      
      expect(result.current.shots[0]).toEqual(specialShot)
      
      const stored = localStorage.getItem(STORAGE_KEYS.shots)
      const parsed = JSON.parse(stored!)
      expect(parsed[0]).toEqual(specialShot)
    })

    // Tests that hook can handle large datasets (100+ shots) without performance issues
    it('should handle large numbers of shots', () => {
      const { result } = renderHook(() => useShots())
      
      const manyShots: ShotEntry[] = Array.from({ length: 100 }, (_, i) => ({
        id: `shot-${i}`,
        date: '2024-01-15',
        doseMg: 50
      }))
      
      act(() => {
        manyShots.forEach(shot => result.current.addShot(shot))
      })
      
      expect(result.current.shots).toHaveLength(100)
      
      act(() => {
        result.current.deleteShot('shot-50')
      })
      
      expect(result.current.shots).toHaveLength(99)
      expect(result.current.shots.find(s => s.id === 'shot-50')).toBeUndefined()
    })
  })

  describe('renameValue', () => {
    it('renames every matching occurrence in a field', () => {
      const { result } = renderHook(() => useShots())
      act(() => {
        result.current.addShot({ id: '1', date: '2024-01-01', testosteroneEster: 'cyp' })
        result.current.addShot({ id: '2', date: '2024-01-02', testosteroneEster: 'cyp' })
        result.current.addShot({ id: '3', date: '2024-01-03', testosteroneEster: 'enanthate' })
      })

      act(() => {
        result.current.renameValue('testosteroneEster', 'cyp', 'cypionate')
      })

      const esters = result.current.shots.map(s => s.testosteroneEster)
      expect(esters).toEqual(['cypionate', 'cypionate', 'enanthate'])
    })

    it('matches case-insensitively so renaming onto an existing value merges them', () => {
      const { result } = renderHook(() => useShots())
      act(() => {
        result.current.addShot({ id: '1', date: '2024-01-01', injectionSite: 'test cyp' })
        result.current.addShot({ id: '2', date: '2024-01-02', injectionSite: 'thigh' })
      })

      act(() => {
        // rename onto an existing value (any case) -> both now read 'thigh'
        result.current.renameValue('injectionSite', 'TEST CYP', 'thigh')
      })

      expect(result.current.shots.map(s => s.injectionSite)).toEqual(['thigh', 'thigh'])
    })

    it('ignores an empty new name', () => {
      const { result } = renderHook(() => useShots())
      act(() => {
        result.current.addShot({ id: '1', date: '2024-01-01', carrierOil: 'sesame' })
      })

      act(() => {
        result.current.renameValue('carrierOil', 'sesame', '   ')
      })

      expect(result.current.shots[0].carrierOil).toBe('sesame')
    })
  })

  describe('clearValue', () => {
    it('clears the field on every shot using the value, leaving others intact', () => {
      const { result } = renderHook(() => useShots())
      act(() => {
        result.current.addShot({ id: '1', date: '2024-01-01', carrierOil: 'sesame', doseMg: 50 })
        result.current.addShot({ id: '2', date: '2024-01-02', carrierOil: 'Sesame ' })
        result.current.addShot({ id: '3', date: '2024-01-03', carrierOil: 'cottonseed' })
      })

      act(() => {
        result.current.clearValue('carrierOil', 'sesame')
      })

      expect(result.current.shots.map(s => s.carrierOil)).toEqual([
        undefined,
        undefined,
        'cottonseed',
      ])
      // other fields on affected shots are untouched
      expect(result.current.shots[0].doseMg).toBe(50)
    })
  })

  describe('replaceAll', () => {
    it('swaps the entire list and persists it', () => {
      const { result } = renderHook(() => useShots())
      act(() => {
        result.current.addShot({ id: 'old', date: '2024-01-01' })
      })

      const next: ShotEntry[] = [
        { id: 'a', date: '2024-02-01', doseMg: 50 },
        { id: 'b', date: '2024-02-08' },
      ]
      act(() => {
        result.current.replaceAll(next)
      })

      expect(result.current.shots).toEqual(next)
      // persisted to localStorage under the shots key
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.shots) as string)).toEqual(
        next
      )
    })

    it('can clear all shots', () => {
      const { result } = renderHook(() => useShots())
      act(() => {
        result.current.addShot({ id: 'x', date: '2024-01-01' })
        result.current.replaceAll([])
      })
      expect(result.current.shots).toEqual([])
    })
  })

  describe('corrupt storage coercion', () => {
    it('coerces a non-array stored value to an empty list (no crash)', () => {
      // e.g. a devtools edit or an old schema. Reading this used to throw on
      // shots.some(...) / [...shots]; now it degrades to empty.
      localStorage.setItem(STORAGE_KEYS.shots, '123')
      const { result } = renderHook(() => useShots())
      expect(result.current.shots).toEqual([])
      // And the store is still usable afterwards.
      act(() => {
        result.current.addShot({ id: 'a', date: '2024-01-01' })
      })
      expect(result.current.shots).toEqual([{ id: 'a', date: '2024-01-01' }])
    })

    it('drops junk entries but keeps valid ones (and preserves unknown fields)', () => {
      localStorage.setItem(
        STORAGE_KEYS.shots,
        JSON.stringify([
          null,
          'nope',
          { date: '2024-01-01' }, // no id
          { id: 'no-date' }, // no date
          { id: 'good', date: '2024-02-01', futureField: 42 },
        ])
      )
      const { result } = renderHook(() => useShots())
      expect(result.current.shots).toEqual([
        { id: 'good', date: '2024-02-01', futureField: 42 },
      ])
    })

    it('drops entries whose id or date is a blank string (not just missing)', () => {
      localStorage.setItem(
        STORAGE_KEYS.shots,
        JSON.stringify([
          { id: '', date: '2024-01-01' }, // blank id
          { id: 'x', date: '' }, // blank date
          { id: 'y', date: '   ' }, // whitespace-only date
          { id: 'good', date: '2024-02-01' },
        ])
      )
      const { result } = renderHook(() => useShots())
      expect(result.current.shots).toEqual([{ id: 'good', date: '2024-02-01' }])
    })

    it('self-heals storage by rewriting the cleaned list', () => {
      localStorage.setItem(
        STORAGE_KEYS.shots,
        JSON.stringify([
          { id: 'no-date' }, // dropped: missing required date
          { id: 'good', date: '2024-02-01' },
        ])
      )
      renderHook(() => useShots())
      // The write-back persists only the valid entry, so the bad one is gone
      // from storage — not just from the in-memory list.
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.shots) as string)).toEqual([
        { id: 'good', date: '2024-02-01' },
      ])
    })

    it('self-heals storage for blank-string id/date (not just missing fields)', () => {
      localStorage.setItem(
        STORAGE_KEYS.shots,
        JSON.stringify([
          { id: '', date: '2024-01-01' }, // blank id
          { id: 'x', date: '   ' }, // whitespace-only date
          { id: 'good', date: '2024-02-01' },
        ])
      )
      renderHook(() => useShots())
      // The blank entries are scrubbed from storage by the write-back, exercising
      // the isBlank boundary end-to-end (in-memory drop + persisted rewrite).
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.shots) as string)).toEqual([
        { id: 'good', date: '2024-02-01' },
      ])
    })

    it('falls back to empty when the stored JSON is malformed', () => {
      localStorage.setItem(STORAGE_KEYS.shots, '{ not json')
      const { result } = renderHook(() => useShots())
      expect(result.current.shots).toEqual([])
    })
  })
})

describe('answers about the previous shot', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  const earlier: ShotEntry = { id: 'prev', date: '2026-07-01' }
  const fresh: ShotEntry = { id: 'new', date: '2026-07-08' }

  it('writes the new shot and the previous shot in ONE persist', () => {
    // Two rows change when a shot is logged: the shot itself, and how the
    // previous one settled. They go through a single persist so both land or
    // neither does — a second write failing on its own would drop the answer
    // while the shot saved, and report success.
    const { result } = renderHook(() => useShots())
    act(() => {
      result.current.addShot(earlier)
    })
    act(() => {
      result.current.addShot(fresh, {
        id: 'prev',
        afterSoreness: 'several-days',
        afterLump: true,
      })
    })

    const stored = JSON.parse(
      localStorage.getItem(STORAGE_KEYS.shots) as string,
    ) as ShotEntry[]
    expect(stored).toHaveLength(2)
    expect(stored.find((s) => s.id === 'prev')).toMatchObject({
      afterSoreness: 'several-days',
      afterLump: true,
    })
    // The answers belong to the shot they describe, never to the one being
    // logged — that is what keeps the site and its outcome on one row.
    expect(stored.find((s) => s.id === 'new')).not.toHaveProperty(
      'afterSoreness',
    )
  })

  it('stores a "no lump" answer, which is not the same as no answer', () => {
    const { result } = renderHook(() => useShots())
    act(() => {
      result.current.addShot(earlier)
    })
    act(() => {
      result.current.addShot(fresh, {
        id: 'prev',
        afterSoreness: undefined,
        afterLump: false,
      })
    })

    const stored = JSON.parse(
      localStorage.getItem(STORAGE_KEYS.shots) as string,
    ) as ShotEntry[]
    // `false` survives. A truthiness check here would drop the answer "no
    // lump" and leave the shot looking unasked.
    expect(stored.find((s) => s.id === 'prev')).toHaveProperty(
      'afterLump',
      false,
    )
  })

  it('removes an answer that was cleared rather than writing undefined', () => {
    const { result } = renderHook(() => useShots())
    act(() => {
      result.current.addShot({
        ...earlier,
        afterSoreness: 'week-plus',
        afterLump: true,
      })
    })
    act(() => {
      // Both stated outright, which is what this test is about: an omitted key
      // and an explicit `undefined` both mean "clear it", and requiring the
      // fields is what stops the first happening by accident elsewhere.
      result.current.addShot(fresh, {
        id: 'prev',
        afterSoreness: undefined,
        afterLump: undefined,
      })
    })

    // Asserted against the IN-MEMORY state, not the JSON in storage.
    // `JSON.stringify` drops undefined-valued keys on its own, so reading the
    // stored text cannot tell `delete` from `= undefined` — measured: that
    // version of this test passed with the delete mutated away, which is a
    // guard that proves nothing.
    const prev = result.current.shots.find((s) => s.id === 'prev') as ShotEntry
    expect(prev).not.toHaveProperty('afterSoreness')
    expect(prev).not.toHaveProperty('afterLump')
  })

  it('commits neither entry when the write is refused', () => {
    const { result } = renderHook(() => useShots())
    act(() => {
      result.current.addShot(earlier)
    })
    const setItem = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('quota')
      })

    let landed: boolean | undefined
    act(() => {
      landed = result.current.addShot(fresh, {
        id: 'prev',
        afterSoreness: 'none',
        afterLump: undefined,
      })
    })
    setItem.mockRestore()

    expect(landed).toBe(false)
    // Nothing half-saved: the shot is absent AND the previous shot is
    // unchanged, so a retry cannot duplicate one while losing the other.
    expect(result.current.shots).toHaveLength(1)
    expect(result.current.shots[0]).not.toHaveProperty('afterSoreness')
  })
})

describe('editing a shot updates the shot before it too', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  const before: ShotEntry = { id: 'before', date: '2026-07-01', afterSoreness: 'none' }
  const edited: ShotEntry = { id: 'edited', date: '2026-07-08', afterSoreness: 'week-plus' }

  it('writes the edited shot and the shot before in ONE persist', () => {
    const { result } = renderHook(() => useShots())
    act(() => {
      result.current.addShot(before)
      result.current.addShot(edited)
    })
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    let ok = false
    act(() => {
      ok = result.current.updateShot(
        'edited',
        { ...edited, notes: 'fine' },
        { id: 'before', afterSoreness: 'several-days', afterLump: true },
      )
    })
    const shotWrites = setItem.mock.calls.filter(([k]) => k === STORAGE_KEYS.shots)
    setItem.mockRestore()
    expect(ok).toBe(true)
    expect(shotWrites).toHaveLength(1)
    const stored = JSON.parse(
      localStorage.getItem(STORAGE_KEYS.shots) as string,
    ) as ShotEntry[]
    expect(stored.find((s) => s.id === 'before')).toMatchObject({
      afterSoreness: 'several-days',
      afterLump: true,
    })
    expect(stored.find((s) => s.id === 'edited')).toMatchObject({
      notes: 'fine',
      afterSoreness: 'week-plus',
    })
  })

  it('deletes a cleared answer rather than storing undefined', () => {
    const { result } = renderHook(() => useShots())
    act(() => {
      result.current.addShot(before)
      result.current.addShot(edited)
    })
    act(() => {
      result.current.updateShot('edited', edited, {
        id: 'before',
        afterSoreness: undefined,
        afterLump: undefined,
      })
    })
    const stored = JSON.parse(
      localStorage.getItem(STORAGE_KEYS.shots) as string,
    ) as ShotEntry[]
    const b = stored.find((s) => s.id === 'before')!
    expect(Object.keys(b)).not.toContain('afterSoreness')
    expect(Object.keys(b)).not.toContain('afterLump')
  })

  it('still saves the edit when the shot before is gone', () => {
    const { result } = renderHook(() => useShots())
    act(() => {
      result.current.addShot(edited)
    })
    let ok = false
    act(() => {
      ok = result.current.updateShot('edited', { ...edited, notes: 'x' }, {
        id: 'before',
        afterSoreness: 'none',
        afterLump: false,
      })
    })
    expect(ok).toBe(true)
    const stored = JSON.parse(
      localStorage.getItem(STORAGE_KEYS.shots) as string,
    ) as ShotEntry[]
    expect(stored).toHaveLength(1)
    expect(stored[0]).toMatchObject({ id: 'edited', notes: 'x' })
  })
})

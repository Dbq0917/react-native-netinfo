/**
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @format
 */

import fetchMock from 'jest-fetch-mock';
import NetInfo from '../index';
import NativeInterface from '../internal/nativeInterface';
import {DEVICE_CONNECTIVITY_EVENT} from '../internal/privateTypes';
import {NetInfoStateType, NetInfoCellularGeneration} from '../internal/types';

// Mock modules
fetchMock.enableMocks();
jest.mock('../internal/nativeModule');
const mockNativeModule = jest.requireMock('../internal/nativeModule').default;

const flushMicrotasks = async (count = 20): Promise<void> => {
  for (let index = 0; index < count; index += 1) {
    await Promise.resolve();
  }
};

interface DeferredResponse {
  promise: Promise<Response>;
  resolve: (response: Response) => void;
}

const createDeferredResponse = (): DeferredResponse => {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return {promise, resolve};
};

beforeAll(() => {
  mockNativeModule.getCurrentState.mockResolvedValue({
    type: NetInfoStateType.cellular,
    isConnected: true,
    isInternetReachable: true,
    details: {
      isConnectionExpensive: true,
      cellularGeneration: NetInfoCellularGeneration['4g'],
    },
  });
});

describe('@react-native-community/netinfo listener', () => {
  describe('Event listener callbacks', () => {
    it('should call the listener on listening', (done) => {
      const listener = jest.fn();
      NetInfo.addEventListener(listener);

      setTimeout(() => {
        expect(listener).toBeCalled();
        done();
      }, 0);
    });

    it('should call the listener on listening with multiple listeners', (done) => {
      const listener1 = jest.fn();
      const listener2 = jest.fn();
      NetInfo.addEventListener(listener1);
      NetInfo.addEventListener(listener2);

      setTimeout(() => {
        expect(listener1).toBeCalled();
        expect(listener2).toBeCalled();
        done();
      }, 0);
    });

    it('should call the listener when the native event is emmitted', () => {
      const listener = jest.fn();
      NetInfo.addEventListener(listener);

      const expectedConnectionType = 'wifi';
      const expectedEffectiveConnectionType = 'unknown';
      const expectedConnectionInfo = {
        type: expectedConnectionType,
        isConnected: true,
        isInternetReachable: true,
        details: {
          isConnectionExpensive: true,
          cellularGeneration: expectedEffectiveConnectionType,
        },
      };

      NativeInterface.eventEmitter.emit(
        DEVICE_CONNECTIVITY_EVENT,
        expectedConnectionInfo,
      );

      expect(listener).toBeCalledWith(expectedConnectionInfo);
    });

    it('should call the listener multiple times when multiple native events are emmitted', () => {
      const listener = jest.fn();
      NetInfo.addEventListener(listener);

      const cellularInfo = {
        type: 'cellular',
        isConnected: true,
        isInternetReachable: true,
        details: {
          isConnectionExpensive: true,
          cellularGeneration: '3g',
        },
      };

      const wifiInfo = {
        type: 'wifi',
        isConnected: true,
        isInternetReachable: true,
        details: {
          isConnectionExpensive: true,
          cellularGeneration: 'unknown',
        },
      };

      NativeInterface.eventEmitter.emit(
        DEVICE_CONNECTIVITY_EVENT,
        cellularInfo,
      );

      expect(listener).toBeCalledWith(cellularInfo);

      NativeInterface.eventEmitter.emit(DEVICE_CONNECTIVITY_EVENT, wifiInfo);

      expect(listener).toBeCalledWith(wifiInfo);

      // The additional time is from the call on listen
      expect(listener).toBeCalledTimes(3);
    });

    it('should call the listener with the correct data when transitioning state from connected to unconnected', () => {
      const listener = jest.fn();
      NetInfo.addEventListener(listener);

      const cellularInfo = {
        type: 'cellular',
        isConnected: true,
        isInternetReachable: true,
        details: {
          isConnectionExpensive: true,
          cellularGeneration: '4g',
        },
      };

      const airplaneModeInfo = {
        type: 'none',
        isConnected: false,
        isInternetReachable: true,
        details: null,
      };

      // Clear the stats from the call on listen
      listener.mockClear();

      NativeInterface.eventEmitter.emit(
        DEVICE_CONNECTIVITY_EVENT,
        cellularInfo,
      );

      expect(listener).toBeCalledWith(cellularInfo);
      expect(listener).toBeCalledTimes(1);

      // Clear the stats from the call on listen
      listener.mockClear();

      NativeInterface.eventEmitter.emit(
        DEVICE_CONNECTIVITY_EVENT,
        airplaneModeInfo,
      );

      expect(listener).toBeCalledWith(airplaneModeInfo);
      expect(listener).toBeCalledTimes(1);

      // Clear the stats from the call on listen
      listener.mockClear();

      NativeInterface.eventEmitter.emit(
        DEVICE_CONNECTIVITY_EVENT,
        cellularInfo,
      );

      expect(listener).toBeCalledWith(cellularInfo);
      expect(listener).toBeCalledTimes(1);
    });

    it('should call all listeners when the native event is emmitted', () => {
      const listener1 = jest.fn();
      const listener2 = jest.fn();
      NetInfo.addEventListener(listener1);
      NetInfo.addEventListener(listener2);

      const expectedConnectionType = 'wifi';
      const expectedEffectiveConnectionType = 'unknown';

      const expectedConnectionInfo = {
        type: expectedConnectionType,
        isConnected: true,
        isInternetReachable: true,
        details: {
          isConnectionExpensive: true,
          cellularGeneration: expectedEffectiveConnectionType,
        },
      };

      NativeInterface.eventEmitter.emit(
        DEVICE_CONNECTIVITY_EVENT,
        expectedConnectionInfo,
      );

      expect(listener1).toBeCalledWith(expectedConnectionInfo);
      expect(listener2).toBeCalledWith(expectedConnectionInfo);
    });

    it('should not call the listener after being removed', () => {
      const listener = jest.fn();
      const unsubscribe = NetInfo.addEventListener(listener);
      unsubscribe();

      // Clear the stats from the call on listen
      listener.mockClear();

      NativeInterface.eventEmitter.emit(DEVICE_CONNECTIVITY_EVENT, {
        type: 'cellular',
        isConnected: true,
        isInternetReachable: true,
        details: {
          isConnectionExpensive: true,
          cellularGeneration: '3g',
        },
      });

      expect(listener).not.toBeCalled();
    });

    it('should call the remaining listeners when one has been removed', () => {
      const listener1 = jest.fn();
      const listener2 = jest.fn();
      const unsubscribe1 = NetInfo.addEventListener(listener1);
      NetInfo.addEventListener(listener2);

      unsubscribe1();

      // Clear the stats from the call on listen
      listener1.mockClear();

      const expectedConnectionType = 'wifi';
      const expectedEffectiveConnectionType = 'unknown';

      const expectedConnectionInfo = {
        type: expectedConnectionType,
        isConnected: true,
        isInternetReachable: true,
        details: {
          isConnectionExpensive: true,
          cellularGeneration: expectedEffectiveConnectionType,
        },
      };

      NativeInterface.eventEmitter.emit(
        DEVICE_CONNECTIVITY_EVENT,
        expectedConnectionInfo,
      );

      expect(listener1).not.toBeCalled();
      expect(listener2).toBeCalledWith(expectedConnectionInfo);
    });

    describe('reachability chain generation', () => {
      afterEach(() => {
        jest.clearAllTimers();
        jest.useRealTimers();
      });

      it('keeps only one reachability chain after switching between Wi-Fi and cellular', async () => {
        jest.useFakeTimers();
        fetchMock.resetMocks();

        const wifiState = {
          type: NetInfoStateType.wifi,
          isConnected: true,
          details: {
            isConnectionExpensive: false,
            cellularGeneration: 'unknown',
          },
        };
        const cellularState = {
          type: NetInfoStateType.cellular,
          isConnected: true,
          details: {
            isConnectionExpensive: true,
            cellularGeneration: NetInfoCellularGeneration['4g'],
          },
        };

        mockNativeModule.getCurrentState.mockResolvedValue({
          ...cellularState,
          isInternetReachable: true,
        });

        const probeDeferreds: DeferredResponse[] = [];
        fetchMock.mockImplementation(() => {
          const probe = createDeferredResponse();
          probeDeferreds.push(probe);
          return probe.promise;
        });

        const resolvePendingProbes = async (): Promise<void> => {
          const pendingProbes = probeDeferreds.splice(0);
          pendingProbes.forEach((probe) => probe.resolve({} as Response));
          await flushMicrotasks(50);
        };

        NetInfo.configure({
          useNativeReachability: false,
          reachabilityShortTimeout: 1000,
          reachabilityLongTimeout: 1000,
          reachabilityRequestTimeout: 10000,
          reachabilityTest: async () => true,
        });

        const listener = jest.fn();
        NetInfo.addEventListener(listener);

        await flushMicrotasks();
        await resolvePendingProbes();

        await jest.advanceTimersByTimeAsync(1000);
        await flushMicrotasks();
        expect(probeDeferreds).toHaveLength(1);

        [wifiState, cellularState, wifiState, cellularState].forEach(
          (networkState) => {
            NativeInterface.eventEmitter.emit(
              DEVICE_CONNECTIVITY_EVENT,
              networkState,
            );
          },
        );

        await resolvePendingProbes();
        expect(listener).toHaveBeenLastCalledWith({
          ...cellularState,
          isInternetReachable: true,
        });

        fetchMock.mockClear();
        probeDeferreds.length = 0;

        for (let cycle = 0; cycle < 3; cycle += 1) {
          await jest.advanceTimersByTimeAsync(1000);
          await flushMicrotasks();
          await resolvePendingProbes();
        }

        expect(fetchMock).toHaveBeenCalledTimes(3);
        expect(jest.getTimerCount()).toBe(1);
      });
    });

    describe('with configuration options', () => {
      beforeAll(() => {
        // Prevent `_checkInternetReachability` from rescheduling.
        jest.useFakeTimers();
      });

      beforeEach(() => {
        fetchMock.resetMocks();
      });

      describe('reachabilityShouldRun', () => {
        function dataProvider() {
          return [
            {
              description: 'reachabilityShouldRun returns true',
              configuration: {
                reachabilityShouldRun: () => true,
              },
              expectedConnectionInfo: {
                type: 'wifi',
                isConnected: true,
                details: {
                  isConnectionExpensive: true,
                  cellularGeneration: 'unknown',
                },
              },
              expectedIsInternetReachable: null,
              expectFetchToBeCalled: true,
            },
            {
              description: 'reachabilityShouldRun returns false',
              configuration: {
                reachabilityShouldRun: () => false,
              },
              expectedConnectionInfo: {
                type: 'wifi',
                isConnected: true,
                details: {
                  isConnectionExpensive: true,
                  cellularGeneration: 'unknown',
                },
              },
              expectedIsInternetReachable: false,
              expectFetchToBeCalled: false,
            },
          ];
        }

        dataProvider().forEach((testCase) => {
          it(testCase.description, () => {
            NetInfo.configure(testCase.configuration);

            const listener = jest.fn();
            NetInfo.addEventListener(listener);

            NativeInterface.eventEmitter.emit(
              DEVICE_CONNECTIVITY_EVENT,
              testCase.expectedConnectionInfo,
            );

            expect(listener).toBeCalledWith({
              ...testCase.expectedConnectionInfo,
              isInternetReachable: testCase.expectedIsInternetReachable,
            });
            expect(listener).toBeCalledTimes(1);

            testCase.expectFetchToBeCalled
              ? expect(fetchMock).toHaveBeenCalled()
              : expect(fetchMock).not.toHaveBeenCalled();
          });
        });
      });
    });
  });
});

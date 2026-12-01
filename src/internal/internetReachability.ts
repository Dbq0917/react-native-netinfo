/**
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @format
 */

import * as PrivateTypes from './privateTypes';
import * as Types from './types';

interface InternetReachabilityChain {
  generation: number;
  controller: AbortController;
  requestTimeoutHandle: ReturnType<typeof setTimeout> | null;
}

export default class InternetReachability {
  private _configuration: Types.NetInfoConfiguration;
  private _listener: PrivateTypes.NetInfoInternetReachabilityChangeListener;
  private _isInternetReachable: boolean | null | undefined = undefined;
  private _chainGeneration = 0;
  private _activeChain: InternetReachabilityChain | null = null;
  private _nextCheckTimeoutHandle: ReturnType<typeof setTimeout> | null = null;

  constructor(
    configuration: Types.NetInfoConfiguration,
    listener: PrivateTypes.NetInfoInternetReachabilityChangeListener,
  ) {
    this._configuration = configuration;
    this._listener = listener;
  }

  private _setIsInternetReachable = (
    isInternetReachable: boolean | null,
  ): void => {
    if (this._isInternetReachable === isInternetReachable) {
      return;
    }

    this._isInternetReachable = isInternetReachable;
    this._listener(this._isInternetReachable);
  };

  private _setExpectsConnection = (expectsConnection: boolean | null): void => {
    this._invalidateChains();

    if (expectsConnection && this._configuration.reachabilityShouldRun()) {
      // If we expect a connection, start the process for finding if we have one
      // Set the state to "null" if it was previously false
      if (!this._isInternetReachable) {
        this._setIsInternetReachable(null);
      }
      // Start a network request to check for internet
      this._startCheckChain();
    } else {
      // If we don't expect a connection or don't run reachability check, just change the state to "false"
      this._setIsInternetReachable(false);
    }
  };

  private _clearNextCheckTimeout = (): void => {
    if (this._nextCheckTimeoutHandle !== null) {
      clearTimeout(this._nextCheckTimeoutHandle);
      this._nextCheckTimeoutHandle = null;
    }
  };

  private _cancelActiveChain = (): void => {
    const activeChain = this._activeChain;
    this._activeChain = null;

    if (activeChain === null) {
      return;
    }

    if (activeChain.requestTimeoutHandle !== null) {
      clearTimeout(activeChain.requestTimeoutHandle);
      activeChain.requestTimeoutHandle = null;
    }
    activeChain.controller.abort();
  };

  private _invalidateChains = (): void => {
    this._chainGeneration += 1;
    this._clearNextCheckTimeout();
    this._cancelActiveChain();
  };

  private _scheduleNextCheck = (generation: number, delay: number): void => {
    this._clearNextCheckTimeout();
    this._nextCheckTimeoutHandle = setTimeout((): void => {
      this._nextCheckTimeoutHandle = null;
      if (generation !== this._chainGeneration) {
        return;
      }
      this._startCheckChain();
    }, delay);
  };

  private _startCheckChain = (): void => {
    const generation = (this._chainGeneration += 1);
    const controller = new AbortController();
    const chain: InternetReachabilityChain = {
      generation,
      controller,
      requestTimeoutHandle: null,
    };
    this._activeChain = chain;

    chain.requestTimeoutHandle = setTimeout((): void => {
      chain.requestTimeoutHandle = null;
      controller.abort();
    }, this._configuration.reachabilityRequestTimeout);

    this._runCheckChain(chain);
  };

  private _runCheckChain = async (
    chain: InternetReachabilityChain,
  ): Promise<void> => {
    const {generation, controller} = chain;

    try {
      const response = await fetch(this._configuration.reachabilityUrl, {
        headers: this._configuration.reachabilityHeaders,
        method: this._configuration.reachabilityMethod,
        cache: 'no-cache',
        signal: controller.signal,
      });

      if (generation !== this._chainGeneration) {
        return;
      }

      const result = await this._configuration.reachabilityTest(response);

      if (generation !== this._chainGeneration) {
        return;
      }

      this._setIsInternetReachable(result);

      if (generation !== this._chainGeneration) {
        return;
      }

      const nextTimeoutInterval = this._isInternetReachable
        ? this._configuration.reachabilityLongTimeout
        : this._configuration.reachabilityShortTimeout;
      this._scheduleNextCheck(generation, nextTimeoutInterval);
    } catch {
      if (generation !== this._chainGeneration) {
        return;
      }

      this._setIsInternetReachable(false);

      if (generation !== this._chainGeneration) {
        return;
      }

      this._scheduleNextCheck(
        generation,
        this._configuration.reachabilityShortTimeout,
      );
    } finally {
      if (chain.requestTimeoutHandle !== null) {
        clearTimeout(chain.requestTimeoutHandle);
        chain.requestTimeoutHandle = null;
      }
      if (this._activeChain === chain) {
        this._activeChain = null;
      }
    }
  };

  public update = (state: PrivateTypes.NetInfoNativeModuleState): void => {
    if (
      typeof state.isInternetReachable === 'boolean' &&
      this._configuration.useNativeReachability
    ) {
      this._setIsInternetReachable(state.isInternetReachable);
    } else {
      this._setExpectsConnection(state.isConnected);
    }
  };

  public currentState = (): boolean | null | undefined => {
    return this._isInternetReachable;
  };

  public tearDown = (): void => {
    this._invalidateChains();
  };
}

/**
 * Copyright (c) Facebook, Inc. and its affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 * @format
 */

import {NativeEventSubscription} from 'react-native';
import NativeInterface from './nativeInterface';
import InternetReachability from './internetReachability';
import * as Types from './types';
import * as PrivateTypes from './privateTypes';

export default class State {
  private _nativeEventSubscription: NativeEventSubscription | null = null;
  private _subscriptions = new Map<Types.NetInfoChangeHandler, number>();
  private _latestState: Types.NetInfoState | null = null;
  private _internetReachability: InternetReachability;
  // Monotonic marker which is bumped whenever a newer state is produced. Any
  // first frame fetched asynchronously can only land while its marker is the
  // current one, so a stale result can never overwrite a newer state.
  private _stateGeneration = 0;
  // Each subscription is tagged with the generation it was created in. A late
  // first frame is dropped once the handler has been removed, even though the
  // promise which resolves it cannot be cancelled.
  private _subscriptionGeneration = 0;

  constructor(configuration: Types.NetInfoConfiguration) {
    // Add the listener to the internet connectivity events
    this._internetReachability = new InternetReachability(
      configuration,
      this._handleInternetReachabilityUpdate,
    );

    // Add the subscription to the native events
    this._nativeEventSubscription = NativeInterface.eventEmitter.addListener(
      PrivateTypes.DEVICE_CONNECTIVITY_EVENT,
      this._handleNativeStateUpdate,
    );

    // Fetch the current state from the native module
    this._fetchCurrentState();
  }

  private _handleNativeStateUpdate = (
    state: PrivateTypes.NetInfoNativeModuleState,
  ): void => {
    // The event represents a newer state, so invalidate any first frame which
    // was requested before it was emitted.
    this._stateGeneration += 1;

    // Update the internet reachability module
    this._internetReachability.update(state);

    // Convert the state from native to JS shape
    const convertedState = this._convertState(state);

    // Update the listeners
    this._latestState = convertedState;
    this._subscriptions.forEach((_generation, handler): void =>
      handler(convertedState),
    );
  };

  private _handleInternetReachabilityUpdate = (
    isInternetReachable: boolean | null | undefined,
  ): void => {
    if (!this._latestState) {
      return;
    }

    const nextState = {
      ...this._latestState,
      isInternetReachable,
    } as Types.NetInfoState;
    this._latestState = nextState;
    this._subscriptions.forEach((_generation, handler): void =>
      handler(nextState),
    );
  };

  public _fetchCurrentState = async (
    requestedInterface?: string,
  ): Promise<Types.NetInfoState> => {
    const stateGeneration = this._stateGeneration;
    const state = await NativeInterface.getCurrentState(requestedInterface);

    // A newer state arrived while the native request was in flight, so this
    // result is stale and must neither update the stored state nor be pushed
    // to the subscribers. It can still be returned to its direct caller.
    if (!requestedInterface && stateGeneration !== this._stateGeneration) {
      return this._convertState(state);
    }

    // Update the internet reachability module
    this._internetReachability.update(state);
    // Convert and store the new state
    const convertedState = this._convertState(state);
    if (!requestedInterface) {
      this._stateGeneration += 1;
      this._latestState = convertedState;
      this._subscriptions.forEach((_generation, handler): void =>
        handler(convertedState),
      );
    }

    return convertedState;
  };

  private _convertState = (
    input: PrivateTypes.NetInfoNativeModuleState,
  ): Types.NetInfoState => {
    if (typeof input.isInternetReachable === 'boolean') {
      return input as Types.NetInfoState;
    } else {
      return {
        ...input,
        isInternetReachable: this._internetReachability.currentState(),
      } as Types.NetInfoState;
    }
  };

  public latest = (
    requestedInterface?: string,
  ): Promise<Types.NetInfoState> => {
    if (requestedInterface) {
      return this._fetchCurrentState(requestedInterface);
    } else if (this._latestState) {
      return Promise.resolve(this._latestState);
    } else {
      return this._fetchCurrentState();
    }
  };

  public add = (handler: Types.NetInfoChangeHandler): void => {
    const subscriptionGeneration = (this._subscriptionGeneration += 1);
    const stateGeneration = this._stateGeneration;

    // Add the subscription handler to our set
    this._subscriptions.set(handler, subscriptionGeneration);

    // Send it the latest data we have
    if (this._latestState) {
      handler(this._latestState);
    } else {
      this.latest().then((state): void => {
        // The handler may have been removed before this first frame came
        // back, or a newer state may have landed in the meantime. In either
        // case this frame is stale and must not be delivered, even though
        // the underlying native promise could not be cancelled.
        if (
          this._subscriptions.get(handler) === subscriptionGeneration &&
          stateGeneration === this._stateGeneration
        ) {
          handler(state);
        }
      });
    }
  };

  public remove = (handler: Types.NetInfoChangeHandler): void => {
    this._subscriptions.delete(handler);
  };

  public tearDown = (): void => {
    if (this._internetReachability) {
      this._internetReachability.tearDown();
    }

    if (this._nativeEventSubscription) {
      this._nativeEventSubscription.remove();
    }

    this._subscriptions.clear();
    this._stateGeneration += 1;
  };
}

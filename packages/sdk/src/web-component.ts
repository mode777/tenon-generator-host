import type { GeneratorDescriptor, ValuePair } from '@tenon/protocol';
import {
  TenonHostClient,
  type CreateSessionOptions,
  type TenonHostClientOptions,
} from './client.js';
import { TenonError } from './errors.js';
import { TenonSession, type TenonResult } from './session.js';

export class TenonGeneratorElement extends HTMLElement {
  static observedAttributes = ['src', 'debug'];

  private clientInstance: TenonHostClient | null = null;
  private sessionInstance: TenonSession | null = null;

  get client(): TenonHostClient {
    if (!this.clientInstance) {
      const src = this.getAttribute('src');
      if (!src) throw new TenonError('internal', 'tenon-generator requires a src');
      const options: TenonHostClientOptions = { src, debug: this.hasAttribute('debug') };
      this.clientInstance = new TenonHostClient(options);
    }
    return this.clientInstance;
  }

  get session(): TenonSession | null {
    return this.sessionInstance;
  }

  async createSession(
    generator: GeneratorDescriptor,
    options: CreateSessionOptions = {},
  ): Promise<TenonSession> {
    this.sessionInstance = await this.client.createSession(generator, options);
    return this.sessionInstance;
  }

  run(values: ValuePair[]): Promise<TenonResult> {
    if (!this.sessionInstance) {
      return Promise.reject(
        new TenonError('session-unknown', 'no active tenon-generator session'),
      );
    }
    return this.sessionInstance.run(values);
  }

  cancel(): void {
    this.sessionInstance?.cancel();
  }

  async dispose(): Promise<void> {
    const session = this.sessionInstance;
    this.sessionInstance = null;
    await session?.dispose();
    await this.clientInstance?.dispose();
    this.clientInstance = null;
  }

  disconnectedCallback(): void {
    void this.dispose();
  }

  attributeChangedCallback(
    name: string,
    oldValue: string | null,
    newValue: string | null,
  ): void {
    if (name !== 'src' || oldValue === newValue || !this.clientInstance) return;
    this.sessionInstance = null;
    void this.clientInstance.dispose();
    this.clientInstance = null;
  }
}

export function defineTenonGenerator(tag = 'tenon-generator'): void {
  if (!customElements.get(tag)) customElements.define(tag, TenonGeneratorElement);
}

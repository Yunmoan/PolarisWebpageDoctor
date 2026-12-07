(function () {
  class PrivateProbe {
    static #token = 'private-fields';

    static {
      window.__wd_private_fields = this.#token;
    }
  }

  return PrivateProbe;
}());

/* eslint-env mocha */
const { expect } = require('chai')
const XboxTokenManager = require('../src/TokenManagers/XboxTokenManager')
const { xboxLiveErrors } = require('../src/common/Constants')

describe('XboxTokenManager error mapping', () => {
  it('maps XErr 2148916222 from response header to an actionable age verification message', () => {
    const manager = Object.create(XboxTokenManager.prototype)
    const cause = {
      response: { headers: new Map([['x-err', '2148916222']]) },
      body: '{"XErr":2148916222}'
    }

    const err = manager.createXboxTokenError(cause)
    expect(err).to.be.an('error')
    expect(err.errorCode).to.equal(2148916222)
    expect(err.message).to.equal(xboxLiveErrors[2148916222])
    expect(err.message).to.include('age verification')
    expect(err.message).to.include('https://www.xbox.com')
    expect(err.cause).to.equal(cause)
  })

  it('maps XErr 2148916222 from response body data.XErr when header is absent', () => {
    const manager = Object.create(XboxTokenManager.prototype)
    const cause = {
      response: { headers: new Map() },
      data: { XErr: 2148916222 },
      body: '{"XErr":2148916222}'
    }

    const err = manager.createXboxTokenError(cause)
    expect(err.errorCode).to.equal(2148916222)
    expect(err.message).to.equal(xboxLiveErrors[2148916222])
  })

  it('falls back to generic message for unknown XErr codes', () => {
    const manager = Object.create(XboxTokenManager.prototype)
    const cause = {
      response: { headers: new Map([['x-err', '9999999999']]) },
      body: 'unknown'
    }

    const err = manager.createXboxTokenError(cause)
    expect(err.errorCode).to.equal(9999999999)
    expect(err.message).to.equal('Xbox Live authentication failed to obtain a XSTS token. XErr: 9999999999\nunknown')
  })
})

package com.bluesense.gateway

object Prefs {
    const val NAME = "bluesense"
    const val URL = "url"
    const val TOKEN = "token"
    /** Sunucudan gelen oda adları (MAC → ad), JSON */
    const val NAMES = "names"
    /** Kullanıcı "Durdur"a bastıysa açılışta ve yeniden başlamada otomatik başlamasın */
    const val STOPPED = "stopped"

    const val DEFAULT_URL = "https://bluesense.canersahin.com"
}
